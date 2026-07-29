"""
mas.orchestrator.runtime
=========================
MAS 运行时编排器 ── 系统启动、运行、关闭的总控。

职责:
- 初始化全局基础设施 (Context_bus, Skills, GlobalTools, Memo, Gateway)
- 接收 User Prompt，创建 System (Root) 节点
- 启动主循环，监控全局状态
- 优雅关闭与资源清理
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Dict, List, Optional

from mas.core.enums import (
    BusTopic,
    InitMode,
    NodeRole,
    NodeState,
    ToolTier,
)
from mas.core.protocols import (
    EventEnvelope,
    NodeConfig,
    SkillEntry,
)
from mas.context.context_bus import ContextBus
from mas.node.agent_node import AgentNode
from mas.skills.registry import SkillsRegistry
from mas.tools.base import LocalToolFactory
from mas.tools.global_tools import GlobalToolManager
from mas.memory.memo import Memo, MemoStore
from mas.gateway.human_gateway import HumanGateway
from mas.llm.client import LLMClient, LLMProvider
from mas.llm.models import ModelRegistry
from mas.llm.token_budget import NodeTokenBudget
from mas.config.config_manager import ConfigManager


class _UninitializedError(RuntimeError):
    """在 initialize() 之前调用了需要初始化的方法"""
    pass


class MASRuntime:
    """
    多智能体系统运行时。

    使用:
        runtime = MASRuntime()
        await runtime.initialize()
        result = await runtime.execute("Your task here")
        await runtime.shutdown()
    """

    def __init__(
        self,
        llm_client: Optional[LLMClient] = None,
        config_manager: Optional[ConfigManager] = None,
        providers: Optional[List[LLMProvider]] = None,
        max_depth: int = 5,
    ):
        self._max_depth = max_depth
        self._logger = logging.getLogger("MASRuntime")

        # 外部注入（构造时可选）
        self._llm_client_override = llm_client
        self._config_manager = config_manager or ConfigManager()
        self._external_providers = providers or []

        # ── 全局基础设施：初始化前为 None ──
        self._bus: Optional[ContextBus] = None
        self._skills: Optional[SkillsRegistry] = None
        self._tool_factory: Optional[LocalToolFactory] = None
        self._global_tools: Optional[GlobalToolManager] = None
        self._memo: Optional[Memo] = None
        self._gateway: Optional[HumanGateway] = None
        self._llm: Optional[LLMClient] = None

        # 运行时状态
        self._root_node: Optional[AgentNode] = None
        self._initialized = False
        self._heartbeat_task: Optional[asyncio.Task[None]] = None
        self._enable_branching = False  # ★ 分支开关: shell 中可切换

        # ★ 共享 human_ask 工具实例 (shell 和 agent_node 共用)
        self._human_ask_tool: Optional[Any] = None

        # ★ 全局 MCP 工具客户端 (所有节点共享)
        self._mcp_client: Optional[Any] = None

        # 对话历史 (跨任务持久化, 用于上下文连续性)
        self._conversation_history: List[Dict[str, str]] = []
        self._max_history_turns: int = 10  # 最多保留 N 轮
        self._max_goal_context_chars: int = 2000  # 注入 goal 的历史文本上限

        # ★ 任务计数器 (用于归档命名)
        self._task_counter: int = 0

    # ─────────────────────────────────────────────────────────────
    # 安全访问器：返回非 None 的已初始化对象（消除 Pyright 报错）
    # ─────────────────────────────────────────────────────────────

    def _require_init(self) -> None:
        if not self._initialized:
            raise _UninitializedError("MASRuntime.initialize() has not been called")

    @property
    def bus(self) -> ContextBus:
        """已初始化的全局事件总线"""
        if self._bus is None:
            raise _UninitializedError("bus not initialized")
        return self._bus

    @property
    def skills(self) -> SkillsRegistry:
        if self._skills is None:
            raise _UninitializedError("skills not initialized")
        return self._skills

    @property
    def tool_factory(self) -> LocalToolFactory:
        if self._tool_factory is None:
            raise _UninitializedError("tool_factory not initialized")
        return self._tool_factory

    @property
    def global_tools(self) -> GlobalToolManager:
        if self._global_tools is None:
            raise _UninitializedError("global_tools not initialized")
        return self._global_tools

    @property
    def memo(self) -> Memo:
        if self._memo is None:
            raise _UninitializedError("memo not initialized")
        return self._memo

    @property
    def gateway(self) -> HumanGateway:
        if self._gateway is None:
            raise _UninitializedError("gateway not initialized")
        return self._gateway

    @property
    def llm(self) -> LLMClient:
        if self._llm is None:
            raise _UninitializedError("llm not initialized")
        return self._llm

    @property
    def config(self) -> ConfigManager:
        return self._config_manager

    # =========================================================================
    # 生命周期
    # =========================================================================

    async def initialize(self) -> None:
        """初始化全局基础设施"""
        if self._initialized:
            return

        self._logger.info("=== Initializing MAS Runtime ===")

        # 1. 创建全局事件总线
        self._bus = ContextBus()

        # 2. 初始化 LLM 统一调用层
        if self._llm_client_override is not None:
            self._llm = self._llm_client_override
        else:
            # 从配置文件加载模型
            self._config_manager.load()
            registry = ModelRegistry(load_builtins=False)

            # 注册配置中的模型
            for spec in self._config_manager.build_model_specs():
                registry.register(spec)

            self._llm = LLMClient(registry=registry)

            # 注册供应商 (从配置中读取 API Key 并创建 Provider)
            self._setup_providers_from_config()

            # 注册外部额外供应商
            for provider in self._external_providers:
                self._llm.register_provider(provider)

        available = self.llm.registry.list_available()
        self._logger.info(f"LLM layer initialized: {len(available)} model(s) available")

        # 设置默认模型
        default_id = self._config_manager.default_model_id
        if default_id and self.llm.registry.get(default_id):
            self.llm.router.default_model = default_id
            self.llm.router.fallback_model = default_id
        elif available:
            self.llm.router.default_model = available[0].model_id
            self.llm.router.fallback_model = available[0].model_id

        # 3. 初始化 Skills 注册表 (先创建, 模板发现)
        self._skills = SkillsRegistry()
        self._skills.discover_templates()  # ★ 扫描 skills/templates/*.yaml

        # 4. 初始化工具层 (自动发现 tools/local/ 和 tools/global/)
        self._tool_factory = LocalToolFactory()
        self._tool_factory.discover()  # ★ 扫描 tools/local/*.py

        self._global_tools = GlobalToolManager(self._bus)
        self._global_tools.discover_and_register()  # ★ 扫描 tools/global/*.py
        await self._global_tools.start_all()

        # ★ 从已发现的工具生成 SkillEntry 并注册
        self._register_tool_skills()

        # 5. 初始化 DB 层 (占位)
        from mas.db.registry import DBRegistry
        self._db = DBRegistry()
        self._db.load_config()

        # 6. 启动 Memo 服务
        self._memo = Memo(self._bus)
        await self._memo.start()

        # 6. 启动 Human Gateway
        self._gateway = HumanGateway(self._bus)
        await self._gateway.start()

        # 7. 初始化共享 human_ask 工具实例
        try:
            from mas.tools.local.human_ask import HumanAskTool
            self._human_ask_tool = HumanAskTool(bus=self._bus)
            await self._human_ask_tool.initialize()
            # 挂载到 bus 上，让 agent_node 可以获取同一实例
            self._bus._shared_human_ask = self._human_ask_tool
        except Exception as e:
            self._logger.warning(f"human_ask 初始化失败: {e}")

        # 8. 初始化全局 MCP 工具
        try:
            mcp_servers = self._config_manager.get_mcp_servers()
            if mcp_servers:
                from mas.tools.mcp_client import MCPToolClient
                self._mcp_client = MCPToolClient()
                for srv in mcp_servers:
                    if isinstance(srv, dict) and srv.get("command"):
                        tools_list = srv.get("tools") or None
                        if isinstance(tools_list, list) and not tools_list:
                            tools_list = None  # 空列表 = 自动发现
                        try:
                            await self._mcp_client.connect(
                                srv["command"], tools_list,
                            )
                            self._logger.info(
                                f"MCP 全局服务器已连接: {srv.get('name', srv['command'])}"
                            )
                        except Exception as e:
                            self._logger.warning(
                                f"MCP 服务器连接失败 [{srv.get('name', '?')}]: {e}"
                            )
                # 挂载到 bus 上，让 agent_node 可以获取
                if self._mcp_client.is_connected:
                    self._bus._shared_mcp_client = self._mcp_client
        except Exception as e:
            self._logger.warning(f"全局 MCP 初始化失败: {e}")

        # 9. 启动全局心跳监控
        self._heartbeat_task = asyncio.create_task(self._heartbeat_monitor())

        self._initialized = True
        self._logger.info("=== MAS Runtime Initialized ===")

    async def execute(
        self,
        user_prompt: str,
        progress_callback: Optional[Any] = None,
    ) -> Dict[str, Any]:
        """
        执行用户任务。

        流程:
        1. 归档上一轮任务数据
        2. 构建带对话上下文的 goal (消解代词/省略)
        3. 构建总线数据清单
        4. 创建 System (Root) 节点
        5. 启动 Root 节点主循环
        6. 保存对话历史
        7. 返回最终结果
        """
        if not self._initialized:
            await self.initialize()

        self._require_init()
        self._task_counter += 1
        task_label = f"task_{self._task_counter}"
        self._logger.info(f"=== Executing {task_label}: {user_prompt[:80]}... ===")

        # ★ 归档上一轮的 bus 数据
        if self._task_counter > 1:
            prev_label = f"task_{self._task_counter - 1}"
            await self.bus.archive_task_data(prev_label)

        # ★ 先判断是否需要引用历史 (只调用一次)
        needs_history = False
        if self._conversation_history:
            needs_history = await self._check_needs_history(user_prompt)

        # ★ 构建带对话上下文的 goal (传入已判断的结果避免重复调用)
        contextualized_goal = await self._build_contextualized_goal(
            user_prompt, needs_history=needs_history
        )

        # ★ 构建轻量元数据摘要 (仅 key + 字数 + 类型，无内容)
        # Blackboard 模式: LLM 知道数据存在，但需要通过 bus_query 工具主动读取
        bus_metadata = ""
        if needs_history:
            bus_metadata = self.bus.build_metadata_only_summary(max_entries=15)

        # ★ 如果有历史元数据，附加到 goal 中
        if bus_metadata:
            contextualized_goal += (
                "\n\n【总线可用数据清单】\n"
                f"{bus_metadata}\n"
                "★ 如需使用上述数据，请在执行时使用 bus_query 工具读取具体内容，不要重新生成已有的数据。"
            )

        instructions = (
            "You are the System root node. Analyze the user's request, "
            "decompose it into sub-tasks, and coordinate child branches."
        )
        if bus_metadata:
            instructions += (
                "\n\n★ 历史数据提示 ★\n"
                "总线上存在之前任务的产出数据（见 goal 中的【总线可用数据清单】）。\n"
                "如果用户要求使用/整理/继续之前的结果:\n"
                "  1. 在 plan 中通过 references 引用对应的 bus_index\n"
                "  2. 执行时使用 bus_query 工具读取具体内容\n"
                "  3. 不要重新生成已有的数据"
            )

        # 创建 System Root 节点
        root_config = NodeConfig(
            node_id="system_root",
            parent_id=None,
            role=NodeRole.SYSTEM,
            display_name="System Root",
            goal=contextualized_goal,
            depth=0,
            max_depth=self._max_depth,
            init_mode=InitMode.DYNAMIC_INJECT,
            instructions=instructions,
            enable_branching=self._enable_branching,
        )

        self._root_node = AgentNode(
            config=root_config,
            bus=self.bus,
            skills_registry=self.skills,
            llm_client=self.llm,
            tool_factory=self.tool_factory,
            progress_callback=progress_callback,
        )

        # 在任务墙发布主任务
        await self.bus.post_task("main_task", {
            "prompt": user_prompt,
            "root_node": root_config.node_id,
            "status": "RUNNING",
            "task_label": task_label,
        })

        # 执行
        result = await self._root_node.run()

        # ★ 保存对话历史 (含摘要)
        await self._save_to_history(user_prompt, result)

        # 更新任务墙
        await self.bus.post_task("main_task", {
            "prompt": user_prompt,
            "root_node": root_config.node_id,
            "status": result.get("status", "UNKNOWN"),
            "result_summary": str(result)[:500],
            "task_label": task_label,
        })

        # ★ 自动持久化总线状态到磁盘
        try:
            saved_path = await self.bus.auto_save(label=task_label)
            if saved_path:
                self._logger.info(f"Bus state auto-saved: {saved_path}")
        except Exception as e:
            self._logger.warning(f"Bus auto-save failed (non-fatal): {e}")

        self._logger.info(f"=== {task_label} Complete: status={result.get('status')} ===")
        return result

    # =========================================================================
    # 对话上下文管理
    # =========================================================================

    async def _build_contextualized_goal(self, user_prompt: str,
                                          needs_history: bool = False) -> str:
        """
        将对话历史注入用户 prompt, 消解代词和省略引用。

        策略:
        - 如果没有历史 → 返回原始 prompt
        - needs_history=True → 用 LLM 消解为自包含任务描述
        - needs_history=False → 原样返回
        """
        if not self._conversation_history or not needs_history:
            return user_prompt

        # 构建历史摘要文本
        history_text = self._format_history_for_prompt()

        # 用 LLM 消解引用
        try:
            resolved = await self.llm.complete_simple(
                system_prompt=(
                    "你是上下文消解器。用户正在与AI系统进行多轮对话。\n"
                    "当前用户的输入可能引用了之前的对话内容（如'继续'、'更难'、'上面的'等）。\n"
                    "你的任务是将用户的当前输入改写为一个完整的、自包含的任务描述，\n"
                    "使其不依赖任何上下文即可理解。\n\n"
                    "规则：\n"
                    "- 保留用户的所有具体要求（数量、格式、语言等约束）\n"
                    "- 将模糊的指代替换为具体内容\n"
                    "- 不要添加用户没有要求的内容\n"
                    "- ★ 如果上一轮已经生成了相关内容（如概念讲解、题目列表等），\n"
                    "  而用户只是需要将这些内容整合或输出成文件，\n"
                    "  则改写时应明确指出'将上一轮已生成的内容整合写入文件'，\n"
                    "  而不是要求重新生成这些内容\n"
                    "- ★ 数据位置明确化：如果用户要求修改或整合上一轮的文件，改写时**必须明确写出具体的文件路径**（请从【对话历史】中提取，如 output/output.md）。\n"
                    "- ★ 如果引用了此前生成的数据，明确指出要使用这些具体位置的数据，而不是含糊地指代。\n"
                    "- 直接输出改写后的任务描述，不要解释\n"
                ),
                user_prompt=(
                    f"【对话历史】\n{history_text}\n\n"
                    f"【用户当前输入】\n{user_prompt}\n\n"
                    "请将用户当前输入改写为自包含的完整任务描述:"
                ),
            )
            if resolved and len(resolved.strip()) > len(user_prompt) // 2:
                self._logger.info(
                    f"Context resolution: '{user_prompt[:50]}...' → '{resolved.strip()[:80]}...'"
                )
                return resolved.strip()
        except Exception as e:
            self._logger.warning(f"Context resolution failed: {e}, using fallback")

        # Fallback: 附加历史摘要
        return (
            f"{user_prompt}\n\n"
            f"【对话上下文(供参考, 上一轮任务信息)】\n{history_text}"
        )

    async def _check_needs_history(self, user_prompt: str) -> bool:
        """
        用 LLM 判断当前任务是否需要引用之前的对话/数据。

        快速判断, 只消耗极少 token:
        - "请告诉我什么是动态规划" → False (完全独立)
        - "我想要更难的5道题" → True (隐含引用: 比之前的题更难)
        - "继续上次的任务" → True (显式引用)
        """
        if not self._conversation_history:
            return False

        # 快速路径: 显式引用关键词 (零 token 消耗)
        explicit_keywords = ["上一个", "上次", "之前的", "继续", "接着", "刚才的"]
        if any(kw in user_prompt for kw in explicit_keywords):
            return True

        # LLM 判断 (极低 token: ~100 input + ~5 output)
        history_summary = self._format_history_for_prompt()
        try:
            resp = await self.llm.complete_simple(
                system_prompt=(
                    "判断用户当前输入是否需要引用之前对话的信息才能正确理解和执行。\n"
                    "只回答 YES 或 NO, 不要解释。\n\n"
                    "YES: 隐含引用 (如'更难的题目'隐含'比之前出过的题更难'),\n"
                    "  比较/修改/继续之前的内容\n"
                    "NO: 完全独立的新任务, 即使之前聊过相关话题也不需要引用"
                ),
                user_prompt=(
                    f"【之前对话摘要】\n{history_summary[:500]}\n\n"
                    f"【用户当前输入】\n{user_prompt}\n\n"
                    "需要引用历史? (YES/NO)"
                ),
            )
            if resp:
                return "YES" in resp.strip().upper()
        except Exception:
            pass

        return False

    def _format_history_for_prompt(self) -> str:
        """将对话历史格式化为可注入 prompt 的文本"""
        parts: List[str] = []
        char_budget = self._max_goal_context_chars
        used = 0

        # 倒序遍历，最近的优先
        for entry in reversed(self._conversation_history[-self._max_history_turns:]):
            role = entry["role"]
            content = entry["content"]
            summary = entry.get("summary", "")
            status = entry.get("status", "")
            failure_details = entry.get("failure_details", "")

            if role == "user":
                line = f"[用户]: {content}"
            else:
                # 优先用摘要, 摘要不存在时截断内容
                if summary:
                    line = f"[系统输出摘要]: {summary}"
                else:
                    line = f"[系统输出]: {content[:300]}..."

                # 附加失败信息 (如有)
                if status in ("PARTIAL", "FAILURE") and failure_details:
                    line += f"\n[执行失败详情]: {failure_details[:300]}"

            if used + len(line) > char_budget:
                parts.append("... (更早的对话已省略)")
                break
            parts.append(line)
            used += len(line)

        parts.reverse()
        return "\n".join(parts)

    async def _save_to_history(self, user_prompt: str, result: Dict[str, Any]) -> None:
        """
        保存本轮对话到历史记录。

        对于 assistant 输出, 尝试生成简洁摘要以节省后续上下文。
        对于 PARTIAL 结果, 会在摘要中明确标注哪些步骤失败及原因。
        """
        # 保存用户输入 (完整)
        self._conversation_history.append({
            "role": "user",
            "content": user_prompt,
        })

        # 提取输出
        output = str(result.get("output", result.get("error", "")))
        status = result.get("status", "UNKNOWN")

        # 提取失败信息 (从 _execution_report 或 output 末尾)
        failure_details = ""
        if status in ("PARTIAL", "FAILURE"):
            # 尝试从 bus 中读取 _execution_report
            report_data = self.bus.get_task(f"system_root:_execution_report")
            if report_data and isinstance(report_data, dict):
                try:
                    report_json = report_data.get("value", "")
                    if report_json:
                        import json as _json
                        steps = _json.loads(report_json)
                        failed_steps = [s for s in steps if s.get("status") == "FAILED"]
                        success_steps = [s for s in steps if s.get("status") == "SUCCESS"]
                        if failed_steps:
                            failure_details = (
                                f"\n执行状态: {status}"
                                f"\n成功步骤({len(success_steps)}): " +
                                ", ".join(s["name"] for s in success_steps) +
                                f"\n失败步骤({len(failed_steps)}): " +
                                "\n".join(
                                    f"  - {s['name']}({s.get('description', '')[:60]}): {s.get('error', '未知')}"
                                    for s in failed_steps
                                )
                            )
                except Exception:
                    pass

            # Fallback: 从输出末尾提取
            if not failure_details and "⚠️" in output:
                failure_idx = output.rfind("⚠️")
                if failure_idx >= 0:
                    failure_details = f"\n执行状态: {status}\n" + output[failure_idx:failure_idx+500]

        # 生成摘要 (长输出时)
        summary = ""
        if len(output) > 500:
            try:
                # ★ 用结构化步骤信息代替截断的全文，避免摘要不准确
                structured_info = ""
                report_data = self.bus.get_task("system_root:_execution_report")
                if report_data and isinstance(report_data, dict):
                    try:
                        import json as _rj
                        steps = _rj.loads(report_data.get("value", "[]"))
                        step_lines = []
                        for s in steps:
                            name = s.get("name", "")
                            status_s = s.get("status", "")
                            desc = s.get("description", "")[:60]
                            err = s.get("error", "")
                            if status_s == "SUCCESS":
                                # 从 bus 获取产出字数
                                bi = s.get("bus_index", name)
                                bus_data = self.bus.get_task(f"system_root:{bi}")
                                size = len(str(bus_data.get("value", ""))) if bus_data and isinstance(bus_data, dict) else 0
                                step_lines.append(f"  ✓ {name}: {desc} (产出{size}字)")
                            else:
                                step_lines.append(f"  ✗ {name}: {desc} — 失败: {err[:80]}")
                        if step_lines:
                            structured_info = "执行步骤:\n" + "\n".join(step_lines)
                    except Exception:
                        pass

                if structured_info:
                    summary_prompt = (
                        f"用户任务: {user_prompt}\n\n{structured_info}"
                    )
                else:
                    summary_prompt = (
                        f"用户任务: {user_prompt}\n\n系统输出约{len(output)}字"
                    )
                if failure_details:
                    summary_prompt += f"\n\n{failure_details}"

                summary = await self.llm.complete_simple(
                    system_prompt=(
                        "用一到两句话概括以下AI系统的执行结果。"
                        "必须说明: 做了什么、产出了什么。"
                        "如果有步骤失败, 必须明确说明哪些步骤失败了及原因。"
                        "例: '讲解了动态规划概念并生成了20道题，但代码实现步骤因LLM服务超时而失败'"
                    ),
                    user_prompt=summary_prompt,
                )
                summary = summary.strip() if summary else ""
            except Exception:
                # 启发式摘要 fallback
                if failure_details:
                    summary = f"执行了任务: {user_prompt[:80]}。{failure_details[:200]}"
                else:
                    summary = f"执行了任务: {user_prompt[:100]}, 产出约 {len(output)} 字"

        # 保存助手输出 + 摘要
        self._conversation_history.append({
            "role": "assistant",
            "content": output[:1500],
            "summary": summary,
            "status": status,
            "failure_details": failure_details,
        })

        # 滚动窗口 (保留最近 N 轮 = 2N 条)
        max_entries = self._max_history_turns * 2
        if len(self._conversation_history) > max_entries:
            self._conversation_history = self._conversation_history[-max_entries:]

    async def shutdown(self) -> None:
        """优雅关闭"""
        self._logger.info("=== Shutting Down MAS Runtime ===")

        # 停止心跳监控
        if self._heartbeat_task is not None:
            self._heartbeat_task.cancel()
            try:
                await self._heartbeat_task
            except asyncio.CancelledError:
                pass

        # 停止服务（检查是否已初始化）
        if self._gateway is not None:
            await self._gateway.stop()
        if self._memo is not None:
            await self._memo.stop()
        if self._global_tools is not None:
            await self._global_tools.stop_all()

        self._initialized = False
        self._logger.info("=== MAS Runtime Shut Down ===")

    # =========================================================================
    # 从配置构建 Provider
    # =========================================================================

    def _setup_providers_from_config(self) -> None:
        """根据配置文件中的 API Key 创建并注册供应商"""
        from mas.llm.client import OpenAICompatibleProvider, AnthropicProvider
        from mas.config.model_catalog import PROVIDERS, get_provider_info

        assert self._llm is not None
        keys = self._config_manager.build_provider_keys()
        urls = self._config_manager.build_provider_urls()

        for provider_id, api_key in keys.items():
            if self._llm.has_provider(provider_id):
                continue

            pinfo = get_provider_info(provider_id)
            base_url = urls.get(provider_id) or (pinfo.base_url if pinfo else "")

            if provider_id == "anthropic":
                self._llm.register_provider(
                    AnthropicProvider(api_key=api_key, base_url=base_url)
                )
            else:
                # 所有其他供应商都走 OpenAI 兼容接口
                self._llm.register_provider(
                    OpenAICompatibleProvider(
                        provider_name=provider_id,
                        api_key=api_key,
                        base_url=base_url,
                    )
                )

    # =========================================================================
    # 注册默认能力
    # =========================================================================

    def _register_tool_skills(self) -> None:
        """
        从工具工厂自动生成 SkillEntry 并注册到 Skills 注册表。

        这样 LLM Prompt 中可以看到所有可用工具的描述。
        """
        from mas.core.protocols import SkillEntry

        # LOCAL 工具: 从 LocalToolFactory 自动发现
        factory = LocalToolFactory()
        factory.discover()
        for tool_id, tool_name in factory.list_tools().items():
            # 尝试获取 description
            try:
                cls = factory._tool_classes.get(tool_id)
                desc = cls.description if cls else tool_name
            except Exception:
                desc = tool_name

            self.skills.register(SkillEntry(
                skill_id=tool_id,
                name=tool_name,
                description=desc,
                category="tool",
                tool_tier=ToolTier.LOCAL_LIGHT,
            ))

        # GLOBAL 工具: 从 GlobalToolManager
        for tool_id, tool_name in self.global_tools.list_services().items():
            self.skills.register(SkillEntry(
                skill_id=tool_id,
                name=tool_name,
                description=f"{tool_name} (global async service)",
                category="tool",
                tool_tier=ToolTier.GLOBAL_HEAVY,
                requires_approval=True,
            ))

        self._logger.info(
            f"Registered {len(self.skills)} tool skills "
            f"({len(self.skills.list_local_tool_ids())} local, "
            f"{len(self.skills.list_global_tool_ids())} global), "
            f"{len(self.skills.list_template_ids())} role templates"
        )

    # =========================================================================
    # 心跳监控
    # =========================================================================

    async def _heartbeat_monitor(self) -> None:
        """定期检测死节点"""
        while True:
            try:
                await asyncio.sleep(10)
                dead_nodes = await self.bus.detect_dead_nodes()
                if dead_nodes:
                    self._logger.warning(f"Dead nodes detected: {dead_nodes}")
                    for node_id in dead_nodes:
                        await self.bus.publish(EventEnvelope(
                            topic=BusTopic.NODE_KILL,
                            sender_id="__monitor__",
                            receiver_id=node_id,
                            payload={"reason": "TTL expired"},
                        ))
            except asyncio.CancelledError:
                break
            except Exception as e:
                self._logger.error(f"Heartbeat monitor error: {e}")

    # =========================================================================
    # 诊断接口
    # =========================================================================

    def get_system_status(self) -> Dict[str, Any]:
        """获取系统整体状态"""
        if not self._initialized or self._bus is None:
            return {"status": "NOT_INITIALIZED"}

        nodes = self.bus.get_all_nodes()
        return {
            "status": "RUNNING",
            "total_nodes": len(nodes),
            "alive_nodes": len([n for n in nodes if n.is_alive()]),
            "terminal_nodes": len([n for n in nodes if n.is_terminal()]),
            "tasks": self.bus.get_all_tasks(),
            "bus_history_size": len(self.bus._history),
            "memo_count": self._memo._store.count if self._memo is not None else 0,
            "global_tools": self._global_tools.list_services() if self._global_tools is not None else {},
            "skills_count": len(self._skills) if self._skills is not None else 0,
            "llm_models_available": len(self._llm.registry.list_available()) if self._llm is not None else 0,
        }