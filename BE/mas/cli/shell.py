"""
mas.cli.shell
==============
MAS 交互式管理终端。

启动流程:
1. 加载 config/models.yaml
2. 如果无模型配置 → 引导用户添加
3. 初始化 Runtime (注册 Provider + 模型)
4. 进入交互循环

功能菜单:
- 任务执行 (输入自然语言 prompt)
- 模型管理 (查看/添加/删除/设默认)
- Skills 管理 (查看/添加/删除)
- 工具管理 (局部+全局)
- 记忆管理 (查看/查询/清空)
- 系统状态
- 配置管理
"""

from __future__ import annotations

import asyncio
import logging
import sys
import os
from typing import Any, Dict, List, Optional, Set

from mas.orchestrator.runtime import MASRuntime
from mas.context.session_manager import SessionManager
from mas.llm.client import LLMClient, LLMRequest, LLMProvider
from mas.llm.client import OpenAICompatibleProvider, AnthropicProvider
from mas.llm.models import (
    ModelRegistry,
    ModelSpec,
    ModelCapability,
    CostTier,
    SpeedTier,
)
from mas.llm.token_budget import NodeTokenBudget
from mas.core.enums import ToolTier
from mas.core.protocols import SkillEntry
from mas.config.config_manager import ConfigManager
from mas.config.model_catalog import (
    PROVIDERS,
    MODEL_CATALOG,
    ProviderInfo,
    CatalogEntry,
    list_providers,
    list_models_for_provider,
    get_catalog_entry,
    get_provider_info,
)


# =============================================================================
# 终端 UI 工具
# =============================================================================

class _C:
    """ANSI 颜色常量"""
    RESET   = "\033[0m"
    BOLD    = "\033[1m"
    DIM     = "\033[2m"
    RED     = "\033[31m"
    GREEN   = "\033[32m"
    YELLOW  = "\033[33m"
    BLUE    = "\033[34m"
    MAGENTA = "\033[35m"
    CYAN    = "\033[36m"
    WHITE   = "\033[37m"


def _banner(text: str, char: str = "═", width: int = 66) -> str:
    border = char * width
    pad = (width - len(text) - 2) // 2
    line = f"{char}{' ' * pad}{text}{' ' * (width - pad - len(text) - 2)}{char}"
    return f"{_C.CYAN}{border}\n{line}\n{border}{_C.RESET}"


def _header(text: str) -> str:
    return f"\n{_C.BOLD}{_C.YELLOW}  ── {text} ──{_C.RESET}"


def _ok(text: str) -> str:
    return f"  {_C.GREEN}+ {_C.RESET} {text}"


def _err(text: str) -> str:
    return f"  {_C.RED}- {_C.RESET} {text}"


def _warn(text: str) -> str:
    return f"  {_C.YELLOW}! {_C.RESET} {text}"


def _info(text: str) -> str:
    return f"  {_C.DIM}{text}{_C.RESET}"


def _prompt(text: str) -> str:
    try:
        return input(f"  {_C.MAGENTA}{text}{_C.RESET}").strip()
    except (EOFError, KeyboardInterrupt):
        return ""


def _table(headers: List[str], rows: List[List[str]], col_widths: Optional[List[int]] = None) -> str:
    if not col_widths:
        col_widths = []
        for i, h in enumerate(headers):
            max_w = len(h)
            for row in rows:
                if i < len(row):
                    max_w = max(max_w, len(str(row[i])))
            col_widths.append(min(max_w + 2, 40))
    lines: List[str] = []
    hdr = ""
    for i, h in enumerate(headers):
        w = col_widths[i] if i < len(col_widths) else 20
        hdr += f"  {_C.BOLD}{h:<{w}}{_C.RESET}"
    lines.append(hdr)
    lines.append(f"  {'─' * sum(col_widths)}")
    for row in rows:
        line = ""
        for i, cell in enumerate(row):
            w = col_widths[i] if i < len(col_widths) else 20
            line += f"  {str(cell):<{w}}"
        lines.append(line)
    return "\n".join(lines)


def _menu(title: str, options: Dict[str, str]) -> None:
    print(_header(title))
    for key, desc in options.items():
        print(f"    {_C.CYAN}[{key}]{_C.RESET}  {desc}")
    print()


# =============================================================================
# 交互式 Shell
# =============================================================================

class MASShell:
    """MAS 交互式管理终端。"""

    def __init__(self, max_depth: int = 5, log_level: str = "WARNING"):
        logging.basicConfig(
            level=getattr(logging, log_level.upper(), logging.WARNING),
            format="%(asctime)s [%(name)-24s] %(levelname)-7s %(message)s",
            datefmt="%H:%M:%S",
        )
        self._config = ConfigManager()
        self._runtime = MASRuntime(config_manager=self._config, max_depth=max_depth)
        self._running = False
        self._task_history: List[Dict[str, Any]] = []
        self._current_node_context: Dict[str, Any] = {}  # 追踪执行中的节点上下文
        self._debug_mode = False  # 调试模式开关

        # ★ 会话管理器
        self._session_mgr = SessionManager()

        # ★ 调试监控器
        from mas.cli.debug_monitor import DebugMonitor
        self._debug_monitor = DebugMonitor()

    # =========================================================================
    # 主入口
    # =========================================================================

    async def start(self) -> None:
        """启动交互式终端"""
        self._print_welcome()

        # 1. 加载配置
        print(f"\n{_C.DIM}  Loading config from: {self._config.config_path}{_C.RESET}")
        self._config.load()

        # 2. 如果无模型，引导添加
        configured = self._config.get_configured_models()
        if not configured:
            print(_warn("No models configured yet."))
            print(_info(f"Config file: {self._config.config_path}"))
            print()
            await self._guided_first_model_setup()

        # 3. 初始化系统
        print(f"\n{_C.DIM}  Initializing MAS system...{_C.RESET}")
        await self._runtime.initialize()
        self._running = True

        # 4. 显示模型状态
        self._check_model_availability()
        print(_ok("System initialized successfully"))

        # 5. ★ 加载会话索引，恢复上次会话或创建新会话
        self._session_mgr.load_index()
        await self._restore_or_create_session()
        print()

        # 6. 主循环
        await self._main_loop()

    async def _guided_first_model_setup(self) -> None:
        """首次启动引导：添加第一个模型"""
        print(_header("First Time Setup — Add a Model"))
        print(_info("Choose a model provider to get started:"))
        print()

        providers = list_providers()
        for i, p in enumerate(providers, 1):
            print(f"    {_C.CYAN}[{i}]{_C.RESET}  {p.display_name}")
        print(f"    {_C.CYAN}[0]{_C.RESET}  Skip (continue without model)")
        print()

        choice = _prompt("Select provider [1]: ") or "1"
        if choice == "0":
            print(_info("Skipped. Use [m add] later to add models."))
            return

        try:
            idx = int(choice) - 1
            if 0 <= idx < len(providers):
                await self._add_model_for_provider(providers[idx])
            else:
                print(_err("Invalid choice."))
        except ValueError:
            print(_err("Invalid input."))

    # =========================================================================
    # 添加模型核心流程
    # =========================================================================

    async def _add_model_for_provider(self, pinfo: ProviderInfo) -> None:
        """为指定供应商添加模型（交互式）"""
        print(_header(f"Setup {pinfo.display_name}"))

        # 1. 获取 API Key
        existing_key = self._config.get_provider_api_key(pinfo.provider_id)
        if existing_key:
            masked = existing_key[:8] + "..." + existing_key[-4:] if len(existing_key) > 12 else "***"
            print(_info(f"Existing API Key: {masked}"))
            change = _prompt("Change API Key? (y/N): ").lower()
            if change != "y":
                api_key = existing_key
            else:
                api_key = _prompt(f"API Key (get from {pinfo.docs_url}): ")
        else:
            # 检查环境变量
            env_val = os.environ.get(pinfo.env_key_name)
            if env_val:
                masked = env_val[:8] + "..." + env_val[-4:] if len(env_val) > 12 else "***"
                print(_ok(f"Found in env ${pinfo.env_key_name}: {masked}"))
                use_env = _prompt("Use this key? (Y/n): ").lower()
                if use_env != "n":
                    api_key = env_val
                else:
                    api_key = _prompt(f"API Key (get from {pinfo.docs_url}): ")
            else:
                print(_info(f"Get your API key from: {pinfo.docs_url}"))
                api_key = _prompt("API Key: ")

        if not api_key:
            print(_err("API Key is required."))
            return

        # 保存 Key
        custom_url = _prompt(f"Custom base URL [{pinfo.base_url}]: ") or None
        self._config.set_provider_key(pinfo.provider_id, api_key, custom_url)

        # 2. 选择模型
        catalog_models = list_models_for_provider(pinfo.provider_id)
        if catalog_models:
            print(_header(f"Available {pinfo.display_name} Models"))
            for i, m in enumerate(catalog_models, 1):
                ctx_k = f"{m.context_window // 1000}k"
                print(f"    {_C.CYAN}[{i}]{_C.RESET}  {m.display_name:<24s} ({m.model_name}, {ctx_k}, {m.cost_tier.value})")
            print(f"    {_C.CYAN}[a]{_C.RESET}  Add ALL above models")
            print(f"    {_C.CYAN}[c]{_C.RESET}  Custom model name")
            print()

            sel = _prompt("Select model(s) [1]: ") or "1"

            if sel.lower() == "a":
                for m in catalog_models:
                    model_id = f"{pinfo.provider_id}/{m.model_name}"
                    # 查找正确的 catalog key
                    for cid, ce in MODEL_CATALOG.items():
                        if ce.provider == pinfo.provider_id and ce.model_name == m.model_name:
                            model_id = cid
                            break
                    self._config.add_model(model_id)
                    print(_ok(f"Added: {m.display_name}"))
            elif sel.lower() == "c":
                await self._add_custom_model(pinfo)
            else:
                # 支持多选: "1,3" 或 "1 3" 或 "1"
                indices = []
                for part in sel.replace(",", " ").split():
                    try:
                        indices.append(int(part) - 1)
                    except ValueError:
                        pass
                for idx in indices:
                    if 0 <= idx < len(catalog_models):
                        m = catalog_models[idx]
                        model_id = f"{pinfo.provider_id}/{m.model_name}"
                        for cid, ce in MODEL_CATALOG.items():
                            if ce.provider == pinfo.provider_id and ce.model_name == m.model_name:
                                model_id = cid
                                break
                        self._config.add_model(model_id)
                        print(_ok(f"Added: {m.display_name}"))
        else:
            await self._add_custom_model(pinfo)

        # 3. 设默认
        models = self._config.get_configured_models()
        if models and not self._config.default_model_id:
            first = models[0]
            if isinstance(first, dict):
                self._config.default_model_id = first.get("model_id", "")
                print(_ok(f"Default model: {first.get('model_id')}"))

        # 4. 保存
        self._config.save()
        print(_ok(f"Config saved to {self._config.config_path}"))

    async def _add_custom_model(self, pinfo: ProviderInfo) -> None:
        """添加自定义模型名"""
        model_name = _prompt("Model API name (e.g. my-custom-model): ")
        if not model_name:
            return
        display = _prompt(f"Display name [{model_name}]: ") or model_name
        ctx_str = _prompt("Context window [32000]: ") or "32000"
        max_out_str = _prompt("Max output tokens [4096]: ") or "4096"

        model_id = f"{pinfo.provider_id}/{model_name}"
        self._config.add_model(
            model_id,
            provider=pinfo.provider_id,
            model_name=model_name,
            display_name=display,
            context_window=ctx_str,
            max_output_tokens=max_out_str,
        )
        print(_ok(f"Added custom model: {model_id}"))

    # =========================================================================
    # 主循环
    # =========================================================================

    async def _main_loop(self) -> None:
        while self._running:
            try:
                self._print_main_menu()
                choice = _prompt("Enter command: ")
                if not choice:
                    continue
                await self._dispatch(choice)
            except KeyboardInterrupt:
                print(f"\n{_warn('Use [q] or [quit] to exit')}")
            except Exception as e:
                print(_err(f"Unexpected error: {e}"))

    async def _dispatch(self, raw: str) -> None:
        parts = raw.split(None, 1)
        cmd = parts[0].lower()
        arg = parts[1] if len(parts) > 1 else ""

        handlers: Dict[str, Any] = {
            "r": self._cmd_run, "run": self._cmd_run,
            "m": self._cmd_models, "models": self._cmd_models,
            "s": self._cmd_skills, "skills": self._cmd_skills,
            "t": self._cmd_tools, "tools": self._cmd_tools,
            "d": self._cmd_memo, "memo": self._cmd_memo, "db": self._cmd_memo,
            "i": self._cmd_status, "status": self._cmd_status, "info": self._cmd_status,
            "c": self._cmd_config, "config": self._cmd_config,
            "debug": self._cmd_debug,
            "session": self._cmd_session, "ss": self._cmd_session,
            "h": self._cmd_help, "help": self._cmd_help, "?": self._cmd_help,
            "q": self._cmd_quit, "quit": self._cmd_quit, "exit": self._cmd_quit,
        }

        handler = handlers.get(cmd)
        if handler:
            await handler(arg)
        else:
            await self._execute_task(raw)

    # =========================================================================
    # [R] 任务执行
    # =========================================================================

    async def _cmd_run(self, arg: str) -> None:
        prompt = arg.strip()
        if not prompt:
            prompt = _prompt("Enter your task: ")
        if not prompt:
            return
        await self._execute_task(prompt)

    async def _execute_task(self, prompt: str) -> None:
        # ★ 懒创建: 第一次真正对话时才创建会话
        self._ensure_session()

        # 清理 Windows 控制台输入中可能带来的 surrogates
        prompt = str(prompt).encode('utf-8', 'replace').decode('utf-8')

        available = self._runtime.llm.registry.list_available()
        if not available:
            print(_err("No models available. Use [m add] to add a model first."))
            return

        default_id = self._runtime.llm.router.default_model
        default_model = self._runtime.llm.registry.get(default_id)
        if default_model and default_model.is_available:
            print(_info(f"Using model: {default_model.display_name} ({default_id})"))
        else:
            fallback = available[0]
            self._runtime.llm.router.default_model = fallback.model_id
            print(_warn(f"Default model unavailable, using: {fallback.display_name}"))

        # ★ 人机回圈: NEEDS_HUMAN 时提示用户输入, 然后继续执行
        current_prompt = prompt
        round_num = 0
        max_human_rounds = 5

        while round_num < max_human_rounds:
            round_num += 1
            self._current_node_context = {}  # 追踪各节点的计划

            print(f"\n{_C.DIM}{'═' * 60}{_C.RESET}")
            if round_num > 1:
                print(f"  {_C.MAGENTA}📝 Human Round {round_num}: 继续执行...{_C.RESET}")
            print(f"{_C.DIM}{'═' * 60}{_C.RESET}\n")

            try:
                # ★ 激活调试监控
                if self._debug_mode and self._runtime._initialized:
                    self._debug_monitor.activate(self._runtime.bus)

                result = await self._execute_with_human_monitor(
                    current_prompt, self._combined_progress_callback,
                )
                status = result.get("status", "UNKNOWN")

                # ── 结果展示 ──
                self._print_result(result)

                self._task_history.append({
                    "prompt": current_prompt, "status": status, "result": result,
                })

                # ★ 会话持久化: 保存 bus 状态和对话历史
                await self._session_auto_save(current_prompt)

                # ── 人机回圈判断 ──
                if status == "NEEDS_HUMAN":
                    print(f"\n  {_C.MAGENTA}{'─' * 50}{_C.RESET}")
                    print(f"  {_C.MAGENTA}系统请求人类协助。你可以:{_C.RESET}")
                    print(f"    {_C.CYAN}1.{_C.RESET} 输入补充指令继续执行")
                    print(f"    {_C.CYAN}2.{_C.RESET} 输入 'skip' 跳过，接受当前结果")
                    print(f"    {_C.CYAN}3.{_C.RESET} 输入 'abort' 放弃整个任务")
                    print(f"  {_C.MAGENTA}{'─' * 50}{_C.RESET}")

                    human_input = _prompt("你的指令: ")
                    if not human_input or human_input.lower() == "skip":
                        print(_info("已跳过。接受当前结果。"))
                        break
                    elif human_input.lower() == "abort":
                        print(_info("已放弃任务。"))
                        break
                    else:
                        # 将人类输入作为新指令继续
                        current_prompt = (
                            f"上一轮任务: {prompt}\n"
                            f"上一轮结果: {str(result.get('output', ''))[:300]}\n"
                            f"人类补充指令: {human_input}"
                        )
                        continue
                else:
                    # 非 NEEDS_HUMAN → 正常结束
                    break

            except Exception as e:
                print(_err(f"Task execution failed: {e}"))
                break

    async def _execute_with_human_monitor(
        self, prompt: str, progress_callback: Any,
    ) -> Dict[str, Any]:
        """
        执行任务 + 人类协助消费者。

        设计:
        - 任务协程: 并行执行所有 branch
        - 消费者协程: 串行从 gateway 队列取请求 → input() → 提交回答
        - human_ask 只阻塞调用它的那个 branch，其它 branch 继续执行
        - 消费者用 run_in_executor(input) 避免阻塞事件循环
        """
        gateway = getattr(self._runtime, '_gateway', None)

        if gateway is None:
            return await self._runtime.execute(
                prompt, progress_callback=progress_callback,
            )

        task_done = asyncio.Event()
        result_holder: Dict[str, Any] = {}

        async def _run_task():
            try:
                result_holder["result"] = await self._runtime.execute(
                    prompt, progress_callback=progress_callback,
                )
            except Exception as e:
                result_holder["result"] = {"status": "FAILURE", "error": str(e)}
            finally:
                task_done.set()

        async def _human_consumer():
            """串行消费人类请求队列，一次处理一个"""
            loop = asyncio.get_event_loop()
            while not task_done.is_set():
                req = await gateway.get_next_request(timeout=0.5)
                if req is None:
                    continue

                # 显示问题
                print(f"\n{_C.YELLOW}{'─' * 60}{_C.RESET}")
                print(f"  {_C.BOLD}{_C.MAGENTA}🙋 Agent 请求人类协助{_C.RESET}")
                print(f"  {_C.DIM}来自: {req.requester_node_id}{_C.RESET}")
                print(f"  {_C.CYAN}问题: {req.description}{_C.RESET}")
                ctx = (req.context_snapshot or {}).get("context", "")
                if ctx:
                    print(f"  {_C.DIM}上下文: {ctx[:300]}{_C.RESET}")
                # 显示排队情况
                pending = gateway.pending_count
                if pending > 0:
                    print(f"  {_C.YELLOW}(还有 {pending} 个请求在排队等待){_C.RESET}")
                print(f"{_C.YELLOW}{'─' * 60}{_C.RESET}")

                try:
                    response_text = await loop.run_in_executor(
                        None,
                        lambda: input(f"  {_C.MAGENTA}你的回答 > {_C.RESET}"),
                    )
                    await gateway.submit_response(req.request_id, response_text.strip())
                    print(_ok("已提交回答，对应分支继续执行...\n"))
                except (EOFError, KeyboardInterrupt):
                    await gateway.submit_response(req.request_id, "(用户跳过)")
                    print(_warn("已跳过。"))

        # ★ 并发: 任务 + 人类消费者
        task_coro = asyncio.create_task(_run_task())
        consumer_coro = asyncio.create_task(_human_consumer())

        await task_done.wait()
        consumer_coro.cancel()
        try:
            await consumer_coro
        except asyncio.CancelledError:
            pass

        return result_holder.get("result", {"status": "FAILURE", "error": "No result"})

    def _print_result(self, result: Dict[str, Any]) -> None:
        """格式化打印执行结果"""
        status = result.get("status", "UNKNOWN")
        status_colors = {
            "SUCCESS": _C.GREEN, "PARTIAL": _C.YELLOW,
            "NEEDS_HUMAN": _C.MAGENTA, "FAILURE": _C.RED,
        }
        color = status_colors.get(status, _C.RED)
        status_icon = {"SUCCESS": "+", "PARTIAL": "~", "NEEDS_HUMAN": "!", "FAILURE": "-"}.get(status, "?")

        print(f"\n{_C.DIM}{'═' * 60}{_C.RESET}")
        print(f"  {_C.BOLD}执行结果{_C.RESET}")
        print(f"{_C.DIM}{'═' * 60}{_C.RESET}")
        print(f"  状态: {color}{status_icon} {status}{_C.RESET}")
        print(f"  节点: {result.get('node_id', 'N/A')}")
        print(f"  步骤: {result.get('steps_completed', 'N/A')}")

        if status == "NEEDS_HUMAN":
            print(f"  {_C.MAGENTA}! 部分步骤需要人类协助{_C.RESET}")

        # ★ 完整输出 (不截断)
        output = result.get("output") or result.get("error", "")
        if output:
            print(f"\n{_C.DIM}{'─' * 60}{_C.RESET}")
            print(f"  {_C.BOLD}输出内容:{_C.RESET}")
            print(f"{_C.DIM}{'─' * 60}{_C.RESET}")
            # 按行打印，加缩进
            for line in str(output).split("\n"):
                print(f"  {line}")
        print(f"{_C.DIM}{'═' * 60}{_C.RESET}")

    def _progress_callback(
        self, node_id: str, event: Any, detail: str = "", depth: int = 0,
    ) -> None:
        """
        Shell 进度回调 — 分层显示。

        depth=0 (system): 无缩进, 完整显示
        depth=1 (branch): 单层缩进
        depth=2+: 深层缩进
        """
        event_name = event.value if hasattr(event, "value") else str(event)
        node_short = node_id.split(".")[-1] if "." in node_id else node_id
        
        # 清理 surrogates 防止 Windows 控制台崩溃
        detail = str(detail).encode('utf-8', 'replace').decode('utf-8')

        # ── 调试信息 (无视深度) ──
        if event_name == "DEBUG_INFO":
            if getattr(self, "_debug_mode", False):
                print(f"\n{_C.YELLOW}┌── [DEBUG: {node_short}] {'─'*50}{_C.RESET}")
                for line in detail.split('\n'):
                    print(f"{_C.YELLOW}│{_C.RESET} {_C.DIM}{line}{_C.RESET}")
                print(f"{_C.YELLOW}└{'─'*50}{_C.RESET}\n")
            return

        # ── 分隔线: System 的关键阶段用分隔线标注 ──
        if depth == 0 and event_name in ("PLAN_VALIDATED", "SYNTHESIZING"):
            self._print_section_separator(event_name, detail, node_short)
            return

        if depth == 0 and event_name == "NODE_STARTED":
            print(f"\n  {_C.CYAN}> [{node_short}] {detail}{_C.RESET}")
            return

        if depth == 0 and event_name == "NODE_FINISHED":
            print(f"\n  {_C.GREEN}+ [{node_short}] {detail}{_C.RESET}")
            return

        # System 级别的 ReAct 和上报用醒目格式
        if depth == 0 and event_name in ("REACT_EVALUATING", "REACT_ESCALATE", "REACT_RETRY"):
            color = {
                "REACT_EVALUATING": _C.YELLOW,
                "REACT_ESCALATE": _C.RED,
                "REACT_RETRY": _C.YELLOW,
            }[event_name]
            icon = {"REACT_EVALUATING": "*", "REACT_ESCALATE": "!", "REACT_RETRY": "@"}[event_name]
            print(f"\n  {color}{'─' * 40}{_C.RESET}")
            print(f"  {color}{icon} [{node_short}] {detail}{_C.RESET}")
            print(f"  {color}{'─' * 40}{_C.RESET}")
            return

        # ── 分支输出: 统一缩进样式 ──
        if depth > 0:
            prefix = f"  {_C.DIM}│{_C.RESET} " * depth

            # 分支起止用小分隔线
            if event_name == "NODE_STARTED":
                sep_line = f"  {_C.DIM}│{_C.RESET} " * (depth - 1) + f"  {_C.DIM}├{'─' * 30}{_C.RESET}"
                print(sep_line)
                print(f"{prefix}{_C.CYAN}> [{node_short}] {detail}{_C.RESET}")
                return
            if event_name == "NODE_FINISHED":
                print(f"{prefix}{_C.GREEN}+ [{node_short}] {detail}{_C.RESET}")
                sep_line = f"  {_C.DIM}│{_C.RESET} " * (depth - 1) + f"  {_C.DIM}└{'─' * 30}{_C.RESET}"
                print(sep_line)
                return
            # 分支的计划也展示
            if event_name == "PLAN_VALIDATED":
                for line in detail.split("\n"):
                    if line.strip():
                        print(f"{prefix}{_C.BLUE}  {line.strip()}{_C.RESET}")
                return
        else:
            prefix = "  "

        STYLE_MAP = {
            "NODE_STARTED":        (_C.CYAN,    ">"),
            "NODE_FINISHED":       (_C.GREEN,   "+"),
            "INTENT_ANALYSIS":     (_C.MAGENTA, "*"),
            "TASK_EXTRACTION":     (_C.MAGENTA, "*"),
            "TOOL_MATCHING":       (_C.MAGENTA, "*"),
            "COMPLEXITY_DECISION": (_C.YELLOW,  "*"),
            "PLAN_GENERATING":     (_C.BLUE,    "*"),
            "PLAN_VALIDATED":      (_C.BLUE,    "+"),
            "STEP_EXECUTING":      (_C.WHITE,   "-"),
            "STEP_COMPLETED":      (_C.GREEN,   "+"),
            "TOOL_CALLING":        (_C.CYAN,    "*"),
            "LLM_CALLING":         (_C.DIM,     "~"),
            "BRANCH_SPAWNING":     (_C.YELLOW,  "*"),
            "BRANCH_WAITING":      (_C.DIM,     "~"),
            "BRANCH_COLLECTED":    (_C.GREEN,   "+"),
            "SYNTHESIZING":        (_C.MAGENTA, "@"),
            "ERROR":               (_C.RED,     "-"),
            "REACT_EVALUATING":    (_C.YELLOW,  "*"),
            "REACT_STEP_FAILED":   (_C.RED,     "!"),
            "REACT_RETRY":         (_C.YELLOW,  "@"),
            "REACT_REPLAN":        (_C.YELLOW,  "*"),
            "REACT_ESCALATE":      (_C.RED,     "!"),
        }

        color, icon = STYLE_MAP.get(event_name, (_C.DIM, "·"))
        print(f"{prefix}{color}{icon} [{node_short}] {detail}{_C.RESET}")

    def _print_section_separator(self, event_name: str, detail: str, node_short: str) -> None:
        """打印 System 级的清晰分隔"""
        if event_name == "PLAN_VALIDATED":
            print(f"\n  {_C.BLUE}{'─' * 50}{_C.RESET}")
            print(f"  {_C.BLUE}📋 [{node_short}] 执行计划:{_C.RESET}")
            # 多行计划详情
            for line in detail.split("\n"):
                if line.strip():
                    print(f"  {_C.BLUE}{line}{_C.RESET}")
            print(f"  {_C.BLUE}{'─' * 50}{_C.RESET}")
        elif event_name == "SYNTHESIZING":
            print(f"\n  {_C.MAGENTA}{'─' * 50}{_C.RESET}")
            print(f"  {_C.MAGENTA}🔄 [{node_short}] {detail}{_C.RESET}")
            print(f"  {_C.MAGENTA}{'─' * 50}{_C.RESET}")

    def _combined_progress_callback(
        self, node_id: str, event: Any, detail: str = "", depth: int = 0,
    ) -> None:
        """组合回调: 终端显示 + 调试监控器写文件"""
        # 终端显示 (原有逻辑)
        self._progress_callback(node_id, event, detail, depth)
        # 调试监控器 (写文件)
        if self._debug_monitor.is_active:
            self._debug_monitor.progress_callback(node_id, event, detail, depth)

    # =========================================================================
    # [D] 调试命令
    # =========================================================================

    async def _cmd_debug(self, arg: str) -> None:
        """调试模式管理"""
        parts = arg.strip().lower().split()
        subcmd = parts[0] if parts else ""

        if subcmd in ("on", "开"):
            self._debug_mode = True
            import os; os.environ["MAS_DEBUG_PROMPTS"] = "1"  # ★ 启用 prompt dump
            if self._runtime._initialized:
                self._debug_monitor.activate(self._runtime.bus)
            print(_ok(f"调试模式已开启. 日志目录: {self._debug_monitor._dir}"))
            print(_info("在另一个终端运行以下命令实时查看:"))
            print(f"    {_C.CYAN}tail -f debug_output/_timeline.txt{_C.RESET}    # 全局时间线")
            print(f"    {_C.CYAN}tail -f debug_output/_data_flow.txt{_C.RESET}   # 数据流追踪")
            print(f"    {_C.CYAN}cat debug_output/_bus_state.txt{_C.RESET}        # Bus 快照")
            print(f"    {_C.CYAN}debug_output/prompts/{_C.RESET}                 # 完整 Prompt 转储")

        elif subcmd in ("off", "关"):
            self._debug_mode = False
            import os; os.environ.pop("MAS_DEBUG_PROMPTS", None)  # ★ 关闭 prompt dump
            self._debug_monitor.deactivate()
            print(_ok("调试模式已关闭"))

        elif subcmd == "bus":
            if not self._runtime._initialized:
                print(_warn("Runtime 未初始化"))
                return
            if not self._debug_monitor.is_active:
                self._debug_monitor.activate(self._runtime.bus)
            output = self._debug_monitor.dump_bus_to_console()
            print(f"\n{_C.YELLOW}{output}{_C.RESET}")

        elif subcmd == "branches" or subcmd == "files":
            files = self._debug_monitor.get_branch_files()
            if not files:
                print(_warn("暂无分支日志"))
                return
            print(_header("分支日志文件"))
            for f in files:
                print(f"    {_C.CYAN}{f}{_C.RESET}")
            print(_info(f"查看方式: cat debug_output/<文件名>"))

        elif subcmd == "timeline":
            n = int(parts[1]) if len(parts) > 1 else 30
            output = self._debug_monitor.read_timeline(tail=n)
            print(f"\n{_C.DIM}{output}{_C.RESET}")

        elif subcmd == "flow":
            n = int(parts[1]) if len(parts) > 1 else 30
            output = self._debug_monitor.read_data_flow(tail=n)
            print(f"\n{_C.DIM}{output}{_C.RESET}")

        elif subcmd == "branch":
            if len(parts) < 2:
                print(_warn("用法: debug branch <文件名或关键字>"))
                return
            keyword = parts[1]
            files = self._debug_monitor.get_branch_files()
            matches = [f for f in files if keyword in f]
            if not matches:
                print(_warn(f"未找到匹配 '{keyword}' 的分支日志"))
                return
            for m in matches:
                content = self._debug_monitor.read_branch_log(m)
                print(f"\n{_C.YELLOW}=== {m} ==={_C.RESET}")
                print(f"{_C.DIM}{content[-3000:]}{_C.RESET}")  # 最后 3000 字符

        else:
            print(_header("调试命令"))
            print(f"    {_C.CYAN}debug on{_C.RESET}           开启调试模式 (写日志到 debug_output/)")
            print(f"    {_C.CYAN}debug off{_C.RESET}          关闭调试模式")
            print(f"    {_C.CYAN}debug bus{_C.RESET}          查看 Bus task_wall 当前状态")
            print(f"    {_C.CYAN}debug branches{_C.RESET}     列出所有分支日志文件")
            print(f"    {_C.CYAN}debug timeline{_C.RESET}     查看最近的执行时间线")
            print(f"    {_C.CYAN}debug flow{_C.RESET}         查看数据流追踪")
            print(f"    {_C.CYAN}debug branch <名>{_C.RESET}  查看特定分支的日志")
            print()
            print(_info(f"当前状态: {'开启' if self._debug_mode else '关闭'}"))
            print(_info(f"日志目录: {self._debug_monitor._dir}"))

    # =========================================================================
    # [M] 模型管理
    # =========================================================================

    async def _cmd_models(self, arg: str) -> None:
        sub = arg.strip().lower() if arg else ""

        if sub in ("", "ls", "list"):
            self._models_list()
        elif sub in ("add", "a"):
            await self._models_add()
        elif sub.startswith("rm ") or sub.startswith("remove "):
            model_id = sub.split(None, 1)[1] if " " in sub else ""
            await self._models_remove(model_id)
        elif sub.startswith("default ") or sub.startswith("d "):
            model_id = sub.split(None, 1)[1] if " " in sub else ""
            self._models_set_default(model_id)
        elif sub in ("info", "i"):
            self._models_info()
        elif sub in ("catalog", "cat"):
            self._models_catalog()
        else:
            _menu("Models", {
                "list|ls":        "List configured models",
                "add|a":          "Add a new model (interactive)",
                "rm <model_id>":  "Remove a model",
                "default <id>":   "Set default model",
                "info|i":         "Show default model details",
                "catalog|cat":    "Browse all available models in catalog",
            })

    def _models_list(self) -> None:
        registry = self._runtime.llm.registry
        all_models = list(registry._models.values())
        default_id = self._runtime.llm.router.default_model

        if not all_models:
            print(_warn("No models configured."))
            print(_info("Use [m add] to add a model."))
            return

        print(_header("Configured Models"))
        rows = []
        for m in all_models:
            is_default = "★" if m.model_id == default_id else ""
            status = f"{_C.GREEN}*{_C.RESET}" if m.is_available else f"{_C.RED}o no key{_C.RESET}"
            rows.append([
                f"{is_default:2s}{m.model_id}",
                m.display_name,
                f"{m.context_window:,}",
                m.cost_tier.value,
                status,
            ])
        print(_table(
            ["ID", "Name", "Context", "Cost", "Status"],
            rows,
            [32, 22, 10, 8, 16],
        ))
        print(_info("  ★ = default    * = API key configured    o = no API key"))

    async def _models_add(self) -> None:
        """交互式添加模型"""
        print(_header("Add Model"))
        providers = list_providers()
        for i, p in enumerate(providers, 1):
            print(f"    {_C.CYAN}[{i}]{_C.RESET}  {p.display_name}")
        print()

        choice = _prompt("Select provider: ")
        try:
            idx = int(choice) - 1
            if 0 <= idx < len(providers):
                await self._add_model_for_provider(providers[idx])
                # 重新加载到 runtime
                await self._reload_models()
            else:
                print(_err("Invalid choice."))
        except ValueError:
            print(_err("Invalid input."))

    async def _models_remove(self, model_id: str) -> None:
        if not model_id:
            model_id = _prompt("Model ID to remove: ")
        if not model_id:
            return
        if self._config.remove_model(model_id):
            self._config.save()
            self._runtime.llm.registry.remove(model_id)
            print(_ok(f"Removed: {model_id} (config updated)"))
        else:
            print(_err(f"Model not found: {model_id}"))

    def _models_set_default(self, model_id: str) -> None:
        if not model_id:
            model_id = _prompt("Model ID to set as default: ")
        if not model_id:
            return
        spec = self._runtime.llm.registry.get(model_id)
        if spec:
            self._runtime.llm.router.default_model = model_id
            self._runtime.llm.router.fallback_model = model_id
            self._config.default_model_id = model_id
            self._config.save()
            print(_ok(f"Default model: {model_id} (config updated)"))
        else:
            print(_err(f"Model not found: {model_id}"))

    def _models_info(self) -> None:
        default_id = self._runtime.llm.router.default_model
        spec = self._runtime.llm.registry.get(default_id) if default_id else None
        if not spec:
            print(_warn("No default model set."))
            return
        print(_header(f"Model: {spec.display_name}"))
        print(f"    ID:           {spec.model_id}")
        print(f"    Provider:     {spec.provider}")
        print(f"    API Name:     {spec.model_name}")
        print(f"    Context:      {spec.context_window:,} tokens")
        print(f"    Max Output:   {spec.max_output_tokens:,} tokens")
        print(f"    Usable:       {spec.usable_window:,} tokens")
        print(f"    Cost:         ${spec.input_cost_per_1k}/1Ki → ${spec.output_cost_per_1k}/1Ko")
        print(f"    Available:    {'Yes' if spec.is_available else 'No (missing API key)'}")
        print(f"    Capabilities: {', '.join(c.value for c in spec.capabilities)}")

    def _models_catalog(self) -> None:
        """浏览模型目录"""
        print(_header("Model Catalog (all supported models)"))
        current_provider = ""
        for mid, entry in MODEL_CATALOG.items():
            if entry.provider != current_provider:
                current_provider = entry.provider
                pinfo = get_provider_info(current_provider)
                name = pinfo.display_name if pinfo else current_provider
                print(f"\n    {_C.BOLD}{name}{_C.RESET}")
            ctx_k = f"{entry.context_window // 1000}k"
            print(f"      {_C.CYAN}{mid:<36s}{_C.RESET} {entry.display_name:<24s} {ctx_k:>8s}  {entry.cost_tier.value}")
        print(_info(f"\n  Total: {len(MODEL_CATALOG)} models across {len(PROVIDERS)} providers"))
        print(_info("  Use [m add] to add any of these models."))

    async def _reload_models(self) -> None:
        """重新从配置加载模型到 runtime"""
        self._config.load()
        registry = self._runtime.llm.registry

        # 清空旧的
        for mid in list(registry._models.keys()):
            registry.remove(mid)

        # 重新加载
        for spec in self._config.build_model_specs():
            registry.register(spec)

        # 重新注册 Provider
        self._runtime._setup_providers_from_config()

        # 更新默认
        default_id = self._config.default_model_id
        available = registry.list_available()
        if default_id and registry.get(default_id):
            self._runtime.llm.router.default_model = default_id
        elif available:
            self._runtime.llm.router.default_model = available[0].model_id

    # =========================================================================
    # [S] Skills 管理
    # =========================================================================

    async def _cmd_skills(self, arg: str) -> None:
        sub = arg.strip().lower() if arg else ""
        if sub in ("", "ls", "list"):
            self._skills_list()
        elif sub in ("add", "a"):
            self._skills_add()
        elif sub.startswith("rm ") or sub.startswith("remove "):
            sid = sub.split(None, 1)[1] if " " in sub else ""
            self._skills_remove(sid)
        elif sub.startswith("info "):
            sid = sub.split(None, 1)[1] if " " in sub else ""
            self._skills_info(sid)
        else:
            _menu("Skills", {
                "list|ls": "List all registered skills", "add|a": "Add a new skill",
                "rm <skill_id>": "Remove a skill", "info <id>": "Show skill details",
            })

    def _skills_list(self) -> None:
        skills = self._runtime.skills.list_all()
        if not skills:
            print(_warn("No skills registered.")); return
        print(_header("Registered Skills"))
        rows = [[s.skill_id, s.name, s.category, s.tool_tier.value,
                 "+" if s.requires_approval else ""] for s in skills]
        print(_table(["ID", "Name", "Category", "Tier", "Approval"], rows, [20, 24, 10, 14, 8]))

    def _skills_add(self) -> None:
        import shutil
        print(_header("Add New Skill"))
        skill_id = _prompt("Skill ID: ")
        if not skill_id: return
        name = _prompt(f"Display name [{skill_id}]: ") or skill_id
        description = _prompt("Description: ") or ""
        category = _prompt("Category [general]: ") or "general"
        tier_str = _prompt("Tier (local_light/global_heavy) [local_light]: ") or "local_light"
        tier = ToolTier.GLOBAL_HEAVY if "global" in tier_str.lower() else ToolTier.LOCAL_LIGHT
        class_path = _prompt("Class path (for local tools): ") or None
        endpoint = _prompt("Endpoint (for global tools): ") or None
        approval = _prompt("Requires approval? (y/N): ").lower() == "y"

        # ★ 创建目录格式 Skill
        skill_dir = Path(__file__).parent.parent / "skills" / "templates" / skill_id
        skill_dir.mkdir(parents=True, exist_ok=True)

        # 生成 SKILL.md
        skill_md = skill_dir / "SKILL.md"
        if not skill_md.exists():
            skill_md.write_text(
                f"---\nname: {name}\ndescription: {description}\n"
                f"category: {category}\nversion: 1.0.0\n---\n\n"
                f"# {name}\n\n{description}\n",
                encoding="utf-8",
            )
            print(_ok(f"Created: {skill_md}"))

        # ★ 参考文件上传
        refs_dir = skill_dir / "references"
        upload_refs = _prompt("\n📎 Upload reference files? (y/N): ").lower() == "y"
        while upload_refs:
            file_path = _prompt("  File path (empty to finish): ")
            if not file_path:
                break
            src = Path(file_path)
            if not src.exists():
                print(_err(f"  File not found: {file_path}"))
                continue
            refs_dir.mkdir(exist_ok=True)
            dst = refs_dir / src.name
            shutil.copy2(str(src), str(dst))
            print(_ok(f"  Copied to: {dst}"))

        # ★ MCP 工具配置
        mcp_tools = []
        add_tools = _prompt("\n🔧 Add skill-specific tools? (y/N): ").lower() == "y"
        while add_tools:
            print(f"  Tool type: {_C.CYAN}[1]{_C.RESET} MCP server  "
                  f"{_C.CYAN}[2]{_C.RESET} Done")
            choice = _prompt("  > ")
            if choice == "1":
                server = _prompt("  MCP server command: ")
                if not server:
                    continue
                tools_str = _prompt("  Specific tools (comma-separated, empty=all): ")
                tools = [t.strip() for t in tools_str.split(",") if t.strip()] if tools_str else []
                mcp_tools.append({"server": server, "tools": tools})
                print(_ok(f"  Added MCP: {server}"))
            else:
                break

        # 将 mcp_tools 写入 SKILL.md frontmatter (如果有)
        if mcp_tools:
            import yaml
            try:
                text = skill_md.read_text(encoding="utf-8")
                if text.startswith("---"):
                    parts = text.split("---", 2)
                    if len(parts) >= 3:
                        fm = yaml.safe_load(parts[1]) or {}
                        fm["mcp_tools"] = mcp_tools
                        new_fm = yaml.dump(fm, default_flow_style=False, allow_unicode=True, sort_keys=False)
                        skill_md.write_text(f"---\n{new_fm}---\n{parts[2]}", encoding="utf-8")
                        print(_ok(f"  MCP tools saved to: {skill_md}"))
            except Exception as e:
                print(_warn(f"  Failed to save mcp_tools to SKILL.md: {e}"))

        # 注册到系统
        self._runtime.skills.register(SkillEntry(
            skill_id=skill_id, name=name, description=description, category=category,
            tool_tier=tier, class_path=class_path, endpoint=endpoint, requires_approval=approval,
        ))
        print(_ok(f"Skill registered: {skill_id}"))
        if refs_dir.exists():
            print(_info(f"  References: {refs_dir}"))
        if mcp_tools:
            print(_info(f"  MCP tools: {len(mcp_tools)} server(s)"))

    def _skills_remove(self, skill_id: str) -> None:
        if not skill_id: skill_id = _prompt("Skill ID to remove: ")
        if not skill_id: return
        print(_ok(f"Removed: {skill_id}") if self._runtime.skills.remove(skill_id)
              else _err(f"Skill not found: {skill_id}"))

    def _skills_info(self, skill_id: str) -> None:
        if not skill_id: skill_id = _prompt("Skill ID: ")
        entry = self._runtime.skills.get(skill_id)
        if not entry: print(_err(f"Not found: {skill_id}")); return
        print(_header(f"Skill: {entry.name}"))
        for k, v in [("ID", entry.skill_id), ("Description", entry.description),
                      ("Category", entry.category), ("Tier", entry.tool_tier.value),
                      ("Class Path", entry.class_path or "N/A"),
                      ("Endpoint", entry.endpoint or "N/A"), ("Approval", entry.requires_approval)]:
            print(f"    {k+':':<14s} {v}")

    # =========================================================================
    # [T] 工具管理
    # =========================================================================

    async def _cmd_tools(self, arg: str) -> None:
        sub = arg.strip().lower() if arg else ""
        if sub in ("", "ls", "list"): self._tools_list()
        elif sub in ("global", "g"): self._tools_list_global()
        elif sub in ("local", "l"): self._tools_list_local()
        elif sub.startswith("mcp"): await self._tools_mcp(sub[3:].strip())
        elif sub.startswith("rm "): await self._tools_remove(sub.split(None, 1)[1] if " " in sub else "")
        else:
            _menu("Tools", {"list|ls": "All tools", "local|l": "Local only",
                            "global|g": "Global only",
                            "mcp": "MCP server management",
                            "mcp list": "List MCP servers",
                            "mcp add": "Add MCP server",
                            "mcp rm <name>": "Remove MCP server",
                            "rm <id>": "Remove global tool"})

    def _tools_list(self) -> None:
        self._tools_list_local(); print(); self._tools_list_global()
        # MCP 工具摘要
        servers = self._config.get_mcp_servers()
        if servers:
            print(f"\n  {_C.CYAN}MCP servers: {len(servers)} configured{_C.RESET}")
            print(f"  Use {_C.BOLD}t mcp list{_C.RESET} for details")

    def _tools_list_local(self) -> None:
        tools = self._runtime.tool_factory.list_tools()
        print(_header("Local Tools (lazy-loaded)"))
        if not tools: print(_info("No local tools.")); return
        print(_table(["Tool ID", "Description"], [[t, d] for t, d in tools.items()], [20, 40]))

    def _tools_list_global(self) -> None:
        details = self._runtime.global_tools.list_detail()
        print(_header("Global Tools (bus services)"))
        if not details: print(_info("No global tools.")); return
        rows = [[d["tool_id"], d["name"], d["tier"],
                 "+" if d["running"] else "-", "+" if d["approval"] else ""] for d in details]
        print(_table(["Tool ID", "Name", "Tier", "Running", "Approval"], rows, [20, 26, 14, 8, 8]))

    async def _tools_remove(self, tool_id: str) -> None:
        if not tool_id: tool_id = _prompt("Tool ID to remove: ")
        if not tool_id: return
        print(_ok(f"Removed: {tool_id}") if await self._runtime.global_tools.unregister(tool_id)
              else _err(f"Tool not found: {tool_id}"))

    # ── MCP 管理 ──

    async def _tools_mcp(self, sub: str) -> None:
        """MCP 服务器管理子命令"""
        if sub in ("", "ls", "list"):
            self._mcp_list()
        elif sub in ("add", "a"):
            await self._mcp_add()
        elif sub.startswith("rm ") or sub.startswith("remove "):
            name = sub.split(None, 1)[1] if " " in sub else ""
            self._mcp_remove(name)
        else:
            _menu("MCP Servers", {
                "list|ls": "List configured MCP servers",
                "add": "Add a new MCP server",
                "rm <name>": "Remove a MCP server",
            })

    def _mcp_list(self) -> None:
        servers = self._config.get_mcp_servers()
        print(_header("MCP Servers (Global)"))
        if not servers:
            print(_info("No MCP servers configured. Use [t mcp add] to add one."))
            return
        rows = []
        for s in servers:
            if isinstance(s, dict):
                name = s.get("name", "?")
                cmd = s.get("command", "?")[:50]
                tools = s.get("tools", [])
                tools_str = ", ".join(tools) if tools else "(auto-discover)"
                rows.append([name, cmd, tools_str[:40]])
        print(_table(["Name", "Command", "Tools"], rows, [15, 50, 40]))

        # 连接状态
        mcp = getattr(self._runtime, '_mcp_client', None)
        if mcp and mcp.is_connected:
            avail = list(mcp.get_available_tools().keys())
            print(f"\n  {_C.GREEN}✓ Connected. Available tools: {avail}{_C.RESET}")
        else:
            print(f"\n  {_C.YELLOW}⚠ Not connected. Restart to activate.{_C.RESET}")

    async def _mcp_add(self) -> None:
        print(f"\n{_C.BOLD}Add MCP Server{_C.RESET}")
        print(f"{_C.DIM}Examples:{_C.RESET}")
        print(f"  npx -y @anthropic/mcp-server-filesystem /path/to/dir")
        print(f"  npx -y @anthropic/mcp-server-github")
        print(f"  python -m my_mcp_server")
        print()

        name = _prompt("Server name (unique ID): ")
        if not name:
            print(_info("Cancelled.")); return

        command = _prompt("Server command: ")
        if not command:
            print(_info("Cancelled.")); return

        tools_str = _prompt("Specific tools (comma-separated, empty=all): ")
        tools = [t.strip() for t in tools_str.split(",") if t.strip()] if tools_str else []

        self._config.add_mcp_server(name, command, tools)
        print(_ok(f"MCP server '{name}' added. Restart to activate."))
        print(_info(f"Config saved to: {self._config.mcp_config_path}"))

    def _mcp_remove(self, name: str) -> None:
        if not name:
            name = _prompt("Server name to remove: ")
        if not name:
            return
        if self._config.remove_mcp_server(name):
            print(_ok(f"MCP server '{name}' removed. Restart to deactivate."))
        else:
            print(_err(f"MCP server '{name}' not found."))

    # =========================================================================
    # [D] 记忆/数据库管理
    # =========================================================================

    async def _cmd_memo(self, arg: str) -> None:
        sub = arg.strip().lower() if arg else ""
        if sub in ("", "ls", "list"): self._memo_list()
        elif sub.startswith("query ") or sub.startswith("q "):
            await self._memo_query(sub.split(None, 1)[1] if " " in sub else "")
        elif sub in ("clear", "c"): self._memo_clear()
        elif sub in ("stats", "s"): self._memo_stats()
        else:
            _menu("Memory / DB", {"list|ls": "Recent entries", "query <kw>": "Search",
                                   "clear|c": "Clear all", "stats|s": "Statistics"})

    def _memo_list(self) -> None:
        store = self._runtime.memo._store
        entries = store.list_all(20)
        if not entries: print(_warn("No memo entries.")); return
        print(_header(f"Recent Memo Entries ({store.count} total)"))
        rows = [[e.memo_id, e.source_node_id, e.source_topic.value[:12],
                 ", ".join(e.tags)[:20], e.summary[:40]] for e in entries]
        print(_table(["ID", "Source", "Topic", "Tags", "Summary"], rows, [14, 16, 14, 22, 40]))

    async def _memo_query(self, keywords: str) -> None:
        if not keywords: keywords = _prompt("Search keywords: ")
        if not keywords: return
        results = await self._runtime.memo.query(keywords=keywords.split())
        if not results: print(_info("No results.")); return
        print(_header(f"Query Results ({len(results)})"))
        for e in results:
            print(f"    {_C.CYAN}[{e.memo_id}]{_C.RESET} {e.summary[:60]}")

    def _memo_clear(self) -> None:
        if _prompt("Clear ALL memo entries? (yes/N): ").lower() != "yes":
            print(_info("Cancelled.")); return
        print(_ok(f"Cleared {self._runtime.memo._store.clear()} entries."))

    def _memo_stats(self) -> None:
        store = self._runtime.memo._store
        print(_header("Memo Statistics"))
        print(f"    Total entries: {store.count}")

    # =========================================================================
    # [I] 系统状态
    # =========================================================================

    async def _cmd_status(self, arg: str) -> None:
        status = self._runtime.get_system_status()
        print(_banner("MAS System Status"))
        for k, v in status.items():
            if isinstance(v, dict):
                print(f"    {k}:")
                for kk, vv in v.items():
                    print(f"      {kk}: {vv}")
            else:
                print(f"    {k}: {v}")
        if self._task_history:
            print(_header(f"Task History ({len(self._task_history)} tasks)"))
            for i, t in enumerate(self._task_history[-5:], 1):
                st = t["status"]
                color = _C.GREEN if st == "SUCCESS" else _C.RED
                print(f"    {i}. {color}[{st}]{_C.RESET} {t['prompt'][:60]}")

    # =========================================================================
    # [C] 配置管理
    # =========================================================================

    async def _cmd_config(self, arg: str) -> None:
        sub = arg.strip().lower() if arg else ""
        if sub.startswith("depth "):
            val = sub.split(None, 1)[1] if " " in sub else ""
            self._config_set_depth(val)
        elif sub in ("branch", "branching"):
            self._config_toggle_branch()
        elif sub in ("log", "loglevel"):
            self._config_set_log()
        elif sub in ("path", "file"):
            print(_info(f"Config file: {self._config.config_path}"))
        else:
            branch_status = f"{_C.GREEN}ON{_C.RESET}" if self._runtime._enable_branching else f"{_C.RED}OFF{_C.RESET}"
            print(_header("Runtime Configuration"))
            print(f"    Config File:    {self._config.config_path}")
            print(f"    Config Exists:  {self._config.config_exists}")
            print(f"    Max Depth:      {self._runtime._max_depth}")
            print(f"    Branching:      {branch_status}")
            print(f"    Default Model:  {self._runtime.llm.router.default_model or 'N/A'}")
            print(f"    Providers:      {list(self._runtime.llm._providers.keys()) or 'None'}")
            n_avail = len(self._runtime.llm.registry.list_available())
            n_total = len(self._runtime.llm.registry._models)
            print(f"    Models:         {n_avail} available / {n_total} configured")
            print()
            _menu("Config Commands", {"depth <N>": "Set max recursion depth",
                                       "branch": "Toggle branching ON/OFF",
                                       "log": "Change log level", "path": "Show config file path"})

    def _config_set_depth(self, val: str) -> None:
        try:
            depth = int(val) if val else int(_prompt("New max depth: "))
            self._runtime._max_depth = depth
            print(_ok(f"Max depth set to {depth}"))
        except ValueError:
            print(_err("Invalid number."))

    def _config_set_log(self) -> None:
        level = _prompt("Log level (DEBUG/INFO/WARNING/ERROR) [WARNING]: ") or "WARNING"
        logging.getLogger().setLevel(getattr(logging, level.upper(), logging.WARNING))
        print(_ok(f"Log level: {level.upper()}"))

    def _config_toggle_branch(self) -> None:
        current = self._runtime._enable_branching
        self._runtime._enable_branching = not current
        status = f"{_C.GREEN}ON{_C.RESET}" if self._runtime._enable_branching else f"{_C.RED}OFF{_C.RESET}"
        print(_ok(f"Branching: {status}"))

    # =========================================================================
    # [H] 帮助
    # =========================================================================

    async def _cmd_help(self, arg: str) -> None:
        print(_banner("MAS Interactive Shell - Help"))
        print(f"""
    {_C.BOLD}Quick Start:{_C.RESET}
      Type any text directly to execute it as a task.

    {_C.BOLD}Task:{_C.RESET}
      {_C.CYAN}[r]{_C.RESET} / [run]        Run a task

    {_C.BOLD}Resources:{_C.RESET}
      {_C.CYAN}[m]{_C.RESET} / [models]     Models (list/add/rm/default/info/catalog)
      {_C.CYAN}[s]{_C.RESET} / [skills]     Skills registry
      {_C.CYAN}[t]{_C.RESET} / [tools]      Local & global tools
      {_C.CYAN}[d]{_C.RESET} / [memo/db]    Memory database

    {_C.BOLD}System:{_C.RESET}
      {_C.CYAN}[i]{_C.RESET} / [status]     System status
      {_C.CYAN}[c]{_C.RESET} / [config]     Runtime configuration
      {_C.CYAN}[ss]{_C.RESET} / [session]   Session management (list/new/switch/rename)
      {_C.CYAN}[debug]{_C.RESET}         Toggle debug visibility mode
      {_C.CYAN}[h]{_C.RESET} / [help]       This help
      {_C.CYAN}[q]{_C.RESET} / [quit]       Shutdown and exit

    {_C.BOLD}Examples:{_C.RESET}
      m add             Add a model interactively
      m catalog         Browse all supported models
      ss list           List all sessions
      ss new My Project Start a new named session
      ss switch 2       Switch to session #2
      r Research quantum computing
""")

    # =========================================================================
    # [SS] 会话管理
    # =========================================================================

    async def _restore_or_create_session(self) -> None:
        """启动时不立即创建会话, 延迟到第一次真正对话时再创建 (懒创建)"""
        # ★ 清理历史空会话 (之前启动时创建但没有任何对话的)
        cleaned = self._session_mgr.cleanup_empty_sessions()
        if cleaned > 0:
            print(_ok(f"Cleaned up {cleaned} empty session(s)"))

        existing = self._session_mgr.list_sessions()
        if existing:
            print(_ok(
                f"{len(existing)} previous session(s) available, "
                f"use {_C.CYAN}[ss]{_C.RESET} to list and switch"
            ))

    def _ensure_session(self) -> str:
        """确保有活跃会话, 如果没有则创建一个 (懒创建)"""
        sid = self._session_mgr.current_session_id
        if sid:
            return sid
        info = self._session_mgr.create_session("新对话")
        print(_ok(f"New session: {_C.CYAN}{info.name}{_C.RESET} ({info.session_id})"))
        return info.session_id

    async def _session_auto_save(self, prompt: str) -> None:
        """任务执行后自动保存会话状态"""
        sid = self._session_mgr.current_session_id
        if not sid or not self._runtime._initialized:
            return
        try:
            await self._session_mgr.save_bus_state(sid, self._runtime.bus)
            self._session_mgr.save_conversation_history(
                sid, self._runtime._conversation_history
            )
            self._session_mgr.update_session_after_task(sid, prompt)
        except Exception as e:
            print(_warn(f"Session auto-save failed: {e}"))

    async def _cmd_session(self, arg: str) -> None:
        """会话管理命令"""
        parts = arg.strip().split(None, 1) if arg.strip() else []
        subcmd = parts[0].lower() if parts else ""
        sub_arg = parts[1] if len(parts) > 1 else ""

        if subcmd in ("", "ls", "list"):
            self._session_list()
        elif subcmd in ("new", "n", "create"):
            await self._session_new(sub_arg)
        elif subcmd in ("switch", "sw", "use"):
            await self._session_switch(sub_arg)
        elif subcmd in ("rename", "rn"):
            self._session_rename(sub_arg)
        elif subcmd in ("delete", "del", "rm"):
            self._session_delete(sub_arg)
        elif subcmd in ("info", "i"):
            self._session_info()
        else:
            _menu("Session Management", {
                "list|ls":         "List all sessions",
                "new [name]":      "Create a new session",
                "switch|sw <N>":   "Switch to session by number",
                "rename <name>":   "Rename current session",
                "delete|rm <N>":   "Archive a session",
                "info":            "Show current session details",
            })

    def _session_list(self) -> None:
        """列出所有会话"""
        sessions = self._session_mgr.list_sessions()
        if not sessions:
            print(_warn("No sessions found."))
            return

        current_id = self._session_mgr.current_session_id
        print(_header("Sessions"))
        rows = []
        for idx, s in enumerate(sessions, 1):
            marker = "→" if s.session_id == current_id else " "
            updated = s.updated_at[:16] if s.updated_at else "N/A"
            last = s.last_prompt[:30] + "..." if len(s.last_prompt) > 30 else (s.last_prompt or "-")
            rows.append([
                f"{marker} {idx}",
                s.name,
                str(s.turn_count),
                str(s.bus_entries),
                updated,
                last,
            ])
        print(_table(
            ["#", "Name", "Turns", "Data", "Updated", "Last Prompt"],
            rows,
            [6, 14, 7, 6, 18, 32],
        ))
        print(_info(f"  → = current. Use [ss switch N] to switch, [ss new] to create."))

    async def _session_new(self, name: str = "") -> None:
        """创建新会话"""
        if not name:
            name = _prompt("Session name: ")
        if not name:
            name = ""

        # 保存当前会话
        old_sid = self._session_mgr.current_session_id
        if old_sid and self._runtime._initialized:
            await self._session_mgr.save_bus_state(old_sid, self._runtime.bus)
            self._session_mgr.save_conversation_history(
                old_sid, self._runtime._conversation_history
            )

        # 创建新会话, 清空 bus 和对话历史
        info = self._session_mgr.create_session(name)
        self._runtime.bus._task_wall.clear()
        self._runtime._conversation_history.clear()
        self._runtime._task_counter = 0
        print(_ok(f"Created and switched to: {_C.CYAN}{info.name}{_C.RESET} ({info.session_id})"))

    async def _session_switch(self, target: str = "") -> None:
        """切换会话"""
        if not target:
            target = _prompt("Session ID or number: ")
        if not target:
            return

        # 解析: 可以输入数字或完整 session_id
        sessions = self._session_mgr.list_sessions()
        session_id = None
        try:
            idx = int(target) - 1
            if 0 <= idx < len(sessions):
                session_id = sessions[idx].session_id
        except ValueError:
            if target.startswith("session_"):
                session_id = target
            else:
                session_id = f"session_{int(target):03d}" if target.isdigit() else None

        if not session_id:
            print(_err(f"Session not found: {target}"))
            return

        # 保存当前会话
        old_sid = self._session_mgr.current_session_id
        if old_sid and self._runtime._initialized:
            await self._session_mgr.save_bus_state(old_sid, self._runtime.bus)
            self._session_mgr.save_conversation_history(
                old_sid, self._runtime._conversation_history
            )

        # 切换
        info = self._session_mgr.switch_session(session_id)
        if not info:
            print(_err(f"Session not found: {session_id}"))
            return

        # 恢复目标会话的 bus 和对话历史
        loaded = await self._session_mgr.load_bus_state(session_id, self._runtime.bus)
        history = self._session_mgr.load_conversation_history(session_id)
        self._runtime._conversation_history = history
        self._runtime._task_counter = info.turn_count

        print(_ok(
            f"Switched to: {_C.CYAN}{info.name}{_C.RESET} "
            f"(turn {info.turn_count}, {loaded} bus entries restored)"
        ))

    def _session_rename(self, new_name: str = "") -> None:
        """重命名当前会话"""
        sid = self._session_mgr.current_session_id
        if not sid:
            print(_err("No active session"))
            return
        if not new_name:
            new_name = _prompt("New name: ")
        if not new_name:
            return
        self._session_mgr.rename_session(sid, new_name)
        print(_ok(f"Renamed to: {new_name}"))

    def _session_delete(self, target: str = "") -> None:
        """归档会话"""
        if not target:
            target = _prompt("Session number to archive: ")
        if not target:
            return
        sessions = self._session_mgr.list_sessions()
        try:
            idx = int(target) - 1
            if 0 <= idx < len(sessions):
                sid = sessions[idx].session_id
                name = sessions[idx].name
                if self._session_mgr.delete_session(sid):
                    print(_ok(f"Deleted: {name} ({sid})"))
                else:
                    print(_err("Failed to archive"))
            else:
                print(_err("Invalid number"))
        except ValueError:
            print(_err("Please enter a session number"))

    def _session_info(self) -> None:
        """显示当前会话详情"""
        session = self._session_mgr.current_session
        if not session:
            print(_warn("No active session"))
            return
        print(_header(f"Session: {session.name}"))
        print(f"    ID:         {session.session_id}")
        print(f"    Created:    {session.created_at[:19]}")
        print(f"    Updated:    {session.updated_at[:19]}")
        print(f"    Turns:      {session.turn_count}")
        print(f"    Bus data:   {session.bus_entries} entries")
        print(f"    Status:     {session.status}")
        if session.last_prompt:
            print(f"    Last task:  {session.last_prompt[:80]}")

    # =========================================================================
    # [Q] 退出
    # =========================================================================

    async def _cmd_quit(self, arg: str) -> None:
        print(f"\n{_C.DIM}  Shutting down...{_C.RESET}")
        # ★ 退出前保存当前会话
        sid = self._session_mgr.current_session_id
        if sid and self._runtime._initialized:
            try:
                await self._session_mgr.save_bus_state(sid, self._runtime.bus)
                self._session_mgr.save_conversation_history(
                    sid, self._runtime._conversation_history
                )
                print(_ok(f"Session '{self._session_mgr.current_session.name}' saved."))
            except Exception as e:
                print(_warn(f"Session save failed: {e}"))
        await self._runtime.shutdown()
        self._running = False
        print(_ok("System shut down. Goodbye!"))

    # =========================================================================
    # 辅助
    # =========================================================================

    def _print_welcome(self) -> None:
        print(f"""
{_C.CYAN}╔══════════════════════════════════════════════════════════════════╗
║                                                                  ║
║   ███╗   ███╗  █████╗  ███████╗                                  ║
║   ████╗ ████║ ██╔══██╗ ██╔════╝   Multi-Agent System             ║
║   ██╔████╔██║ ███████║ ███████╗   Recursive Agent Framework      ║
║   ██║╚██╔╝██║ ██╔══██║ ╚════██║                                  ║
║   ██║ ╚═╝ ██║ ██║  ██║ ███████║   v0.3.0                         ║
║   ╚═╝     ╚═╝ ╚═╝  ╚═╝ ╚══════╝                                  ║
║                                                                  ║
╚══════════════════════════════════════════════════════════════════╝{_C.RESET}
""")

    def _print_main_menu(self) -> None:
        available = self._runtime.llm.registry.list_available() if self._runtime._initialized else []
        default_id = self._runtime.llm.router.default_model if self._runtime._initialized else ""
        skill_count = len(self._runtime.skills) if self._runtime._initialized else 0

        n = len(available)
        model_indicator = f"{_C.GREEN}{n} model{'s' if n!=1 else ''}{_C.RESET}" if n > 0 else f"{_C.RED}no models{_C.RESET}"
        default_short = default_id.split("/")[-1] if "/" in default_id else (default_id or "N/A")

        # ★ 显示当前会话
        session = self._session_mgr.current_session
        session_tag = f"{_C.CYAN}{session.name}{_C.RESET} (turn {session.turn_count})" if session else f"{_C.RED}no session{_C.RESET}"

        # ★ 分支状态
        branch_tag = f"{_C.GREEN}branch:ON{_C.RESET}" if self._runtime._enable_branching else f"{_C.RED}branch:OFF{_C.RESET}"

        print(f"  {_C.DIM}───── [{model_indicator}{_C.DIM}] [default: {_C.WHITE}{default_short}{_C.DIM}] [{skill_count} skills] [{branch_tag}{_C.DIM}] [session: {session_tag}{_C.DIM}] ─────{_C.RESET}")
        print(f"  {_C.BOLD}What can I help you with?{_C.RESET}  {_C.DIM}(type [h] for help, [ss] for sessions, [q] to quit){_C.RESET}")

    def _check_model_availability(self) -> None:
        available = self._runtime.llm.registry.list_available()
        all_models = list(self._runtime.llm.registry._models.values())
        unavailable = [m for m in all_models if not m.is_available]

        if not all_models:
            print(_warn("No models configured. Use [m add] to add one."))
        elif not available:
            print(_err(f"{len(unavailable)} model(s) configured but none have API keys."))
            print(_info("Use [m add] to configure API keys."))
        else:
            names = ", ".join(m.display_name for m in available[:3])
            suffix = f" +{len(available)-3} more" if len(available) > 3 else ""
            print(_ok(f"{len(available)} model(s) ready: {names}{suffix}"))
            if unavailable:
                print(_warn(f"{len(unavailable)} model(s) missing API key"))


# =============================================================================
# 入口点
# =============================================================================

async def run_shell(max_depth: int = 5, log_level: str = "WARNING") -> None:
    shell = MASShell(max_depth=max_depth, log_level=log_level)
    await shell.start()