"""
mas.reasoning.engine
=====================
推理引擎 — AgentNode 的"大脑"。

纯推理层，不直接操作 Bus。所有方法接收数据、返回数据，
由 AgentNode 负责 Bus/Branch 交互。

七阶段支持:
1. extract_intents      → 意图提取 (逻辑原子任务拆分)
2. extract_requirements → 要求提取 (全局约束)
3. judge_atomicity      → 物理原子性判断
4. generate_plan        → 执行计划 (含 bus_index / output_format / references)
5. review_plan          → 三重审查 (逻辑链 + 依赖 + 格式对齐)
6. rewrite_prompt       → 组装结构化 Prompt
7. synthesize_result    → 结果综合

辅助:
- execute_llm           → LLM 单次调用
- check_step_result     → 步骤结果检验
- evaluate_execution    → ReAct 整体评估
- plan_recovery         → 失败恢复
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Dict, List, Optional, Set

from mas.core.enums import (
    ActionScope, ContextCategory, ProgressEvent, TaskComplexity,
)
from mas.core.protocols import (
    NodeConfig, PDDLAction, PDDLPlan, ProgressCallback,
)
from mas.context.context_branch import ContextBranch
from mas.skills.registry import SkillsRegistry
from mas.llm.client import LLMClient, LLMRequest
from mas.llm.token_budget import NodeTokenBudget


logger = logging.getLogger(__name__)


def _safe_json(text: str) -> Any:
    """安全 JSON 解析 (处理 markdown 包裹)"""
    c = text.strip()
    if c.startswith("```"):
        c = c.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
    return json.loads(c)


class ReasoningEngine:
    """
    推理引擎 — 纯推理，不操作 Bus。
    """

    def __init__(
        self,
        config: NodeConfig,
        ctx: ContextBranch,
        llm: LLMClient,
        skills: SkillsRegistry,
        budget: NodeTokenBudget,
        progress: Optional[ProgressCallback] = None,
    ):
        self._config = config
        self._ctx = ctx
        self._llm = llm
        self._skills = skills
        self._budget = budget
        self._progress = progress
        self._logger = logging.getLogger(f"Reasoning.{config.node_id}")

    def _emit(self, event: ProgressEvent, detail: str = "") -> None:
        if self._progress:
            self._progress(
                self._config.node_id, event, detail, self._config.depth
            )

    # =====================================================================
    # Phase 1-3: 任务综合评估 (Intents, Requirements, Atomicity合并)
    # =====================================================================

    async def assess_task(self, goal: str, depth: int = 0, bus_inventory: str = "", skills_desc: str = "") -> Dict[str, Any]:
        """
        一次合并分析用户的目标，返回拆分的tasks、全局requirements，以及原子性(complexity/batch)判断。
        从而取代原有的 extract_intents, extract_requirements, judge_atomicity，降低TTFB并节省token。
        """
        self._emit(ProgressEvent.INTENT_ANALYSIS, f"综合评估与拆分: {goal[:100]}...")

        # 深度 >= 3 防无限递归
        if depth >= 3:
            return {
                "tasks": [{"task_id": "task_1", "description": goal, "bus_index": "main_output"}],
                "requirements": [],
                "complexity": "ATOMIC",
                "reasoning": "max depth reached"
            }

        bus_section = ""
        if "总线可用数据清单" not in goal:
            bus_section = f"【总线可用数据清单】:\n{bus_inventory or '(空)'}\n绝对不要在任务中编造、引用或假定任何不存在的前置数据！\n"

        model_hint = ""
        try:
            _model_spec = self._llm.get_model_for_task()
            if _model_spec:
                model_hint = (
                    f"当前执行模型单次最大输出约为 {_model_spec.max_output_tokens} tokens (≈{_model_spec.max_output_tokens // 2}字)。"
                    f"批量预估(estimated_output)不应使 batch_size 超出模型单次输出上限的80%。\n"
                )
        except Exception:
            pass

        resp = await self._llm.complete_simple(
            system_prompt=(
                "你是综合任务分析评估器。请一次完成三件事：\n"
                "A. 提取具体任务(tasks)：将目标拆分为逻辑独立的步骤，分配英文 bus_index。注意文件读出/写入通常与内容生成合并为一个任务（如提供文件路径利用 file_writer 模版直接写入），不单独拆分。\n"
                "B. 提取全局约束(requirements)：提取关于输出语言、格式、限制等全局要求。\n"
                "C. 判断物理原子性(complexity)：\n"
                "   - ATOMIC: 独立单步执行（所有工具调用、文件读写、总线查询均属于 ATOMIC）\n"
                "   - BATCH: 需要生成/创作大批同类型**全新**内容（提取特征包括: total_items, suggested_batch_size, estimated_output_per_item）。\n"
                "   - COMPOSITE: 异构长任务需要多分支协作。\n\n"
                f"{model_hint}\n"
                "必须要以 JSON 返回如下格式：\n"
                "{\n"
                '  "tasks": [{"task_id":"task_1","description":"...","bus_index":"english_key"}],\n'
                '  "requirements": ["约束1", "约束2"],\n'
                '  "complexity": "ATOMIC" | "BATCH" | "COMPOSITE",\n'
                '  "reasoning": "判断理由",\n'
                '  "total_items": 0,\n'
                '  "suggested_batch_size": 0,\n'
                '  "estimated_output_per_item": 0\n'
                "}"
            ),
            user_prompt=(
                f"任务: {goal}\n当前深度: {depth}\n\n"
                f"{bus_section}"
                + (f"\n【可用技能模板】:\n{skills_desc}\n" if skills_desc else "")
            ),
            budget=self._budget,
            response_format="json",
        )
        try:
            result = _safe_json(resp)
            if isinstance(result, dict) and "tasks" in result:
                return result
        except Exception:
            pass
        return {
            "tasks": [{"task_id": "task_1", "description": goal, "bus_index": "main_output"}],
            "requirements": [],
            "complexity": "ATOMIC",
            "reasoning": "fallback parsing failed",
            "total_items": 0, "suggested_batch_size": 0, "estimated_output_per_item": 0
        }

    # =====================================================================
    # Phase 4a: 计划前研究 (ReAct pre-loop)
    # =====================================================================

    async def plan_research(
        self,
        tasks: List[Dict[str, str]],
        requirements: List[str],
        available_tools: str = "",
        skill_planning_context: str = "",
        bus: Any = None,
        skills_catalog: str = "",
    ) -> str:
        """
        计划前研究阶段: 滑动窗口 CoT 设计。
        每一轮都构建一个全新的单次 user 消息，包含:
          [任务] + [历史总结(压缩)] + [上一步工具意图和结果(原始)]
        LLM 每轮输出自然语言推理文本 + 可选的工具调用。
        system prompt 完全静态，支持 prompt cache。
        """
        tasks_text = "\n".join(
            f"  - {t.get('task_id','')}: {t.get('description','')}"
            for t in tasks
        )
        reqs_text = "\n".join(f"  - {r}" for r in requirements) if requirements else "(无)"

        # ─── 静态 system prompt (完整prompt缓存友好) ───
        system_prompt = (
            "你是计划前的信息研究与压缩助手。\n"
            "★★ 你不是任务执行者！只负责查阅参考资料并生成规划所需的研究摘要。★★\n\n"
            "【你的工作模式】每一轮你都会收到以下三段信息：\n"
            "  1. [任务]: 当前需要研究并为之规划的目标任务\n"
            "  2. [历史总结]: 你之前所有研究轮次的压缩摘要\n"
            "  3. [上一步操作与结果]: 上一次工具调用的意图描述 + 工具返回的原始内容\n\n"
            "【每轮输出规范】\n"
            "A. 先输出融合总结(3-5句话): 将[历史总结]的内容与本轮工具返回的新信息合并，"
            "产出一份覆盖式的新摘要。这份总结将直接替换下一轮的[历史总结]。\n"
            "B. 然后做出判断：\n"
            "   - 若还需要更多信息: 先用一行说明调用意图（'我需要…所以调用…'），然后发起工具调用。\n"
            "   - 若信息已充足: 直接以 `[Output]:` 开头输出最终结构化报告，不再调用工具。\n\n"
            "最终报告格式:\n"
            "```\n"
            "[Output]:\n"
            "## 任务理解\n"
            "- 简述任务目标和类型\n\n"
            "## 适用技能与执行规范\n"
            "- 核心工作流程与关键约束\n\n"
            "## 关键参数与数据\n"
            "- 总线上已有哪些前置数据\n\n"
            "## 规划建议\n"
            "```\n"
            + (f"[技能模板目录] (如需了解用法，可使用 file_reader 读取):\n{skills_catalog}\n" if skills_catalog else "")
        )

        tools = [
            {
                "type": "function",
                "function": {
                    "name": "file_reader",
                    "description": "读取本地文件内容 (如 Skill 参考文档)",
                    "parameters": {
                        "type": "object",
                        "properties": {"path": {"type": "string"}},
                        "required": ["path"]
                    }
                }
            },
            {
                "type": "function",
                "function": {
                    "name": "bus_query",
                    "description": "查询总线上的共享数据",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "action": {"type": "string", "enum": ["list_keys", "read_key"]},
                            "key": {"type": "string", "description": "要读取的键名(仅read_key模式必须)"}
                        },
                        "required": ["action"]
                    }
                }
            },
            {
                "type": "function",
                "function": {
                    "name": "web_search",
                    "description": "联网搜索引擎",
                    "parameters": {
                        "type": "object",
                        "properties": {"query": {"type": "string"}},
                        "required": ["query"]
                    }
                }
            },
            {
                "type": "function",
                "function": {
                    "name": "web_fetch",
                    "description": "抓取目标网页文本",
                    "parameters": {
                        "type": "object",
                        "properties": {"url": {"type": "string"}},
                        "required": ["url"]
                    }
                }
            }
        ]

        from mas.llm.client import LLMRequest
        import json as _json

        # ─── 滑动窗口状态 ───
        running_summary = "(尚无历史信息，这是第一轮)"
        last_intent = ""
        last_tool_result = ""
        _read_paths: set = set()
        max_rounds = 6

        def _build_user_message(is_first: bool) -> str:
            base = (
                f"[任务]:\n{tasks_text}\n\n"
                f"[全局要求]:\n{reqs_text}\n\n"
                f"[历史总结]:\n{running_summary}"
            )
            if is_first:
                return base + "\n\n请分析任务，决定是否需要查询信息（先说明调用意图再调用工具），或若无需查询直接输出 [Output] 摘要报告。"
            else:
                return (
                    base
                    + f"\n\n[上一步操作]: {last_intent}"
                    + f"\n\n[上一步结果]:\n{last_tool_result[:2500]}"
                    + "\n\n现在请输出新的[历史总结]（将替换上面的旧版本）。""要求：保留旧总结中仍然重要的信息，融入本轮新结果，形成完整的进展摘要。不要丢弃之前的关键发现。""\n然后决定：继续调用工具（说明意图）或输出 [Output] 报告。"
                )

        async def _run_tool(name: str, args: dict) -> str:
            try:
                if name == "file_reader":
                    path = args.get("path", "")
                    if not path:
                        return "ERROR: Missing path"
                    _norm = str(path).replace("\\", "/").lower()
                    if _norm in _read_paths:
                        return f"[已读取过] '{path}' — 请参考历史总结中已有的信息。"
                    _read_paths.add(_norm)
                    from pathlib import Path
                    content = Path(path).read_text(encoding="utf-8")
                    if len(content) > 3000:
                        content = content[:3000] + "\n...(文件已截断，如需更多内容请分段读取)"
                    return content

                elif name == "bus_query" and bus:
                    action = args.get("action", "list_keys")
                    if action == "list_keys":
                        keys = bus.list_task_keys()
                        return "总线 Keys:\n" + "\n".join(keys[:50])
                    elif action == "read_key":
                        key = args.get("key", "")
                        entry = bus.get_task(key)
                        return str(entry.get("value", ""))[:2000] if entry else "(未找到记录)"

                elif name == "web_search":
                    query = args.get("query", "")
                    if query:
                        from mas.tools.local.web_search import WebSearchTool
                        _ws = WebSearchTool()
                        await _ws.initialize()
                        result = await _ws.execute({"query": query, "max_results": 5})
                        await _ws.cleanup()
                        return str(result)[:3000]

                elif name == "web_fetch":
                    url = args.get("url", "")
                    if url:
                        from mas.tools.local.web_fetch import WebFetchTool
                        _wf = WebFetchTool()
                        await _wf.initialize()
                        result = await _wf.execute({"url": url})
                        await _wf.cleanup()
                        return str(result)[:3000]

                return f"Tool '{name}' not recognized."
            except Exception as e:
                return f"Tool Execution Error: {e}"

        for round_idx in range(max_rounds):
            is_first = (round_idx == 0)
            user_msg = _build_user_message(is_first)

            # ★ 每轮只有 2 条消息: system + user  (完全滑动窗口，不堆叠)
            messages = [
                {"role": "system", "content": system_prompt},
                {"role": "user",   "content": user_msg},
            ]

            req = LLMRequest(system_prompt="", user_prompt="", messages=messages, tools=tools)
            resp = await self._llm.complete(req, budget=self._budget)

            # ─── 处理 LLM 输出文本 ───
            text_output = (resp.content or "").strip()

            if text_output:
                # 检查是否已完成研究
                if "[Output]:" in text_output:
                    self._emit(ProgressEvent.DEBUG_INFO,
                               f"[计划研究] 研究完成 ({len(text_output)} 字, round={round_idx+1})")
                    return text_output

                # 否则将 LLM 文本输出作为压缩总结窗口，滚动更新
                # 截取到合理长度，防止下一轮 user 消息过大
                running_summary = text_output[:800]
                self._emit(ProgressEvent.DEBUG_INFO,
                           f"[计划研究] Round {round_idx+1} CoT: {text_output[:80]}...")

            # ─── 执行工具调用 ───
            if not resp.tool_calls:
                # 没有工具调用 且 没有 [Output] — 直接返回已有总结
                if text_output:
                    return text_output
                break

            # 处理第一个工具 (一轮只处理一个工具，保证人类可理解的思维链粒度)
            tc = resp.tool_calls[0]
            func = tc.get("function", {})
            name = func.get("name", "")
            try:
                args = _json.loads(func.get("arguments", "{}") or "{}")
            except Exception:
                args = {}

            last_intent = f"调用 {name}({_json.dumps(args, ensure_ascii=False)})"
            self._emit(ProgressEvent.DEBUG_INFO, f"[计划研究] {last_intent}")
            last_tool_result = await _run_tool(name, args)

        # 轮次耗尽时返回最后的运行摘要
        self._emit(ProgressEvent.DEBUG_INFO,
                   f"[计划研究] 轮次耗尽，返回最终摘要 ({len(running_summary)} 字)")
        return f"[Output]:\n## 研究摘要\n{running_summary}\n"

    # =====================================================================
    # Phase 4b: 计划生成
    # =====================================================================

    async def generate_plan(
        self,
        tasks: List[Dict[str, str]],
        requirements: List[str],
        available_tools: str = "",
        feedback: str = "",
        previous_plan: str = "",
        bus_inventory: str = "",
        skill_planning_context: str = "",
        enable_branching: bool = False,
        research_context: str = "",
    ) -> PDDLPlan:
        """
        根据当前的Tasks制定执行计划，需要规范每一步的产出是什么；格式是什么；上传到总线后，后续步骤应该如何读取[References]。
        skill_planning_context: 来自匹配 Skill 的规划策略，指导 LLM 按领域 SOP 生成计划。
        """
        self._emit(ProgressEvent.PLAN_GENERATING, f"生成计划: {len(tasks)} 个任务")

        tasks_lines = []
        for t in tasks:
            # ★ 标记注入的前置任务
            if t.get("_injected_pre_step"):
                line = (
                    f"  {t.get('task_id','')}: {t.get('description','')} "
                    f"(bus_index: {t.get('bus_index','')})"
                    f"\n    ★ 此任务是系统自动注入的前置步骤，必须作为 LOCAL 步骤执行，产出上传到 bus_index: {t.get('bus_index','')}。"
                )
            else:
                line = f"  {t.get('task_id','')}: {t.get('description','')} (bus_index: {t.get('bus_index','')})"
            if "_batch_chunks" in t and t["_batch_chunks"]:
                pre = t.get("_batch_pre_step", {})
                pre_bus = pre.get("bus_index", "")
                pre_tid = pre.get("task_id", "")
                batch_mode = t.get("_batch_mode", "delegation")
                line += (
                    f"\n    ★ 系统建议: 本任务属于大批量(BATCH)。"
                    f"前置步骤 {pre_tid} 已注入任务列表，"
                    f"其产出(bus_index: {pre_bus})包含完整的总列表。"
                )
                if batch_mode == "delegation":
                    line += f"\n    请为以下每个分组(chunk)创建一个独立的 DELEGATION(子分支) 步骤:"
                else:
                    line += f"\n    请为以下每个分组(chunk)创建一个独立的 LOCAL 步骤(串行执行):"
                for i, chunk in enumerate(t["_batch_chunks"]):
                    ref_pre = chunk.get("references_pre_step", "")
                    line += f"\n      - 分组{i+1}: {chunk['description']} (references: [{ref_pre}]) (输出索引: {chunk['bus_index']})"
                line += f"\n    ★ 注意: 每个步骤必须 references [{pre_bus}]，从总列表中取出对应编号段。"
                if batch_mode == "delegation":
                    line += "\n    ★ 注意: 所有分支完成后，请加入一个 COORDINATION 节点聚合结果。"
            tasks_lines.append(line)
        tasks_text = "\n".join(tasks_lines)
        reqs_text = "\n".join(f"  - {r}" for r in requirements) if requirements else "  (无)"

        # ★ 构建反馈段: 包含上次的计划 + 具体错误
        feedback_section = ""
        if feedback:
            feedback_section = "\n\n★★ 上一次生成的计划存在以下问题，请在本次生成中严格修复：\n" + feedback
            if previous_plan:
                feedback_section += f"\n\n上一次生成的计划（需修复的原计划）:\n{previous_plan}"

        # ★ 动态 Rule 11: 检测是否有 Phase 3 的分批建议
        has_batch_chunks = any("_batch_chunks" in t and t["_batch_chunks"] for t in tasks)
        batch_mode = next((t.get("_batch_mode", "delegation") for t in tasks if "_batch_chunks" in t), "delegation")
        if has_batch_chunks:
            if batch_mode == "delegation":
                rule_11 = (
                    "11. ★ 系统已分批(极重要): 任务列表中标记了'★★ 前置步骤'和'★ 系统建议'的任务已由系统自动分组。\n"
                    "    你的计划**必须严格遵循**以下三阶段模式:\n"
                    "    阶段A: LOCAL 步骤 — 生成完整的总列表(仅标题/摘要，不需要详细内容)，上传到指定 bus_index\n"
                    "    阶段B: DELEGATION 步骤×N — 每个分支 references 阶段A的 bus_index，从总列表中取出自己负责的编号段进行详细处理\n"
                    "    阶段C: COORDINATION 步骤 — 聚合所有分支结果\n"
                    "    **绝对不要**跳过阶段A直接进入分支！这会导致各分支产出重复内容。\n"
                )
            else:
                rule_11 = (
                    "11. ★ 系统已分批-串行模式(极重要): 任务列表中标记了'★ 系统建议'的任务已由系统自动分组。\n"
                    "    分支功能已关闭，你的计划**必须使用纯 LOCAL 步骤串行执行**:\n"
                    "    步骤1: LOCAL — 生成完整的总列表(仅标题/摘要)，上传到指定 bus_index\n"
                    "    步骤2~N: LOCAL — 每个分组作为一个独立的 LOCAL 步骤，依次串行执行，每步 references 总列表的 bus_index\n"
                    "    最后: LOCAL — 整合所有分组的产出为最终交付物\n"
                    "    **绝对不要**使用 DELEGATION 或 COORDINATION！\n"
                )
        else:
            rule_11 = (
                "11. ★ 批量任务贪心策略(极重要): 如果任务要求收集/生成 N 个同类条目（如找10道题、搜5篇论文），\n"
                "    **必须**用单个 LOCAL 步骤一次性尝试获取全部，而不是拆成 N 个 DELEGATION 分支！\n"
                "    策略: Step1(LOCAL)一次搜索获取全部 → Step2(LOCAL)检查数量是否足够 → 不足时Step3(LOCAL)补充搜索。\n"
                "    绝对不要出现'找第1道题的分支' + '找第2道题的分支'这种一题一分支的模式。\n"
            )

        resp = await self._llm.complete_simple(
            system_prompt=(
                "根据当前的Tasks制定执行计划 (JSON 数组)。需要规范每一步的产出是什么；格式是什么；上传到总线后，后续步骤应该如何读取[References]。每步必须包含:\n"
                "- step_id: 编号(从1)\n"
                "- name: 英文步骤名\n"
                f"- scope: {'LOCAL | DELEGATION | COORDINATION' if enable_branching else 'LOCAL (★分支功能已关闭，只能使用LOCAL)'}\n"
                "- description: 描述该步需要完成的内容 (作为Goal)\n"
                "- bus_index: 产出存储的总线索引 (英文, 计划内唯一)\n"
                "- output_format: 期望输出格式描述 (用于规范LLM的输出)\n"
                "- references: 需读取的前置 bus_index 列表\n"
                "- applicable_requirements: 本步适用的要求列表 (根据Goal判断装载哪些requirement，不需要则为空)\n"
                "- preconditions: 前置步骤 name 列表\n\n"
                "★ 规则:\n"
                "1. DELEGATION(分配给子节点) 是异步的! 开启子分支执行。如果后续步骤B需读取 DELEGATION 步骤A的产出，**绝对不能**直接在A后面执行B。中间**必须**有一个 COORDINATION 步骤收集A的结果！\n"
                "2. 如果使用 COORDINATION 聚合子分支结果，必须将合并后的结果上传到指定的 bus_index 中，保证后续读取不出错\n"
                "3. bus_index 必须全局唯一\n"
                "4. references 中的值必须是之前某步的 bus_index\n"
                "5. 计划的最后一步**必须**是一个 LOCAL 步骤，用于整合、汇编前面所有步骤的产出为最终交付物。这一步必须 references 所有关键的前置 bus_index\n"
                "6. COORDINATION 仅用于收集异步分支(DELEGATION)的结果。如果计划中没有 DELEGATION 步骤，则**绝对不要**使用 COORDINATION\n"
                "7. ★ 文件写入规则: file_writer 支持追加写入(mode:'a')和总线直写(bus_refs)。\n"
                "   - 各步骤可以各自用 mode:'a' 向同一文件追加内容，不会覆盖前面的操作\n"
                "   - 但仍需考虑写入顺序: 先写标题/讲解，再写题目，最后写总结\n"
                "   - 或者用 bus_refs 直接从总线读取并写入文件(LLM无需读取内容，最省token)\n"
                "   - 系统已提供文件级写锁，并行写入同一文件时自动排队，不会死锁\n"
                "8. 后续步骤涉及内容输出的 output_format 应该是 'markdown文本' 或 '纯文本'，不要是 JSON，JSON仅仅用于规划和任务拆分\n"
                "9. 如果用户要求特定文件格式(如md)，所有内容步骤都应该按该格式输出文本\n"
                "10. ★ applicable_requirements 精确性(极重要): 每步只放与该步骤**直接相关**的 requirement。\n"
                "    例如：全局要求'包含10道题'，但步骤是'收集3道中等题'，则该步骤的 applicable_requirements 应为 ['收集3道中等难度的题目']，\n"
                "    而**不是**全局的 ['包含10道题']。全局 requirement 会误导子节点产出错误数量。\n"
                + rule_11 +
                "12. ★ 动态修正幻觉依赖(极重要): 任务描述(Tasks)中可能存在幻觉（如错误地假定总线上已有某前置数据）。\n"
                "    如果反馈(feedback)报错说某个引用(references)的数据不存在，你**必须**忽略任务描述里的读取指示，并**主动增加一个前置的 LOCAL 步骤**来自己搜索或生成这个缺失的数据！\n"
                "13. ★ 原子性评估(极重要): 每个步骤必须是原子性的，即一个步骤只产出一个清晰的交付物。\n"
                "    - 单步产出不应超过 8000 字。如果预估超出，必须拆成多步(如 chunk_0, chunk_1)\n"
                "    - 一个步骤不应同时做「生成内容」和「写入文件」，应拆分为内容生成步骤 + 整合写入步骤\n"
                "    - 「生成N个项目」的步骤，如果N较大(≥5)，必须分批:\n"
                "      • 每个chunk步骤处理 3-5 个项目\n"
                "      • 每个chunk步骤 references 总列表(master_list)的 bus_index\n"
                f"\n可用工具:\n{available_tools or '(无)'}"
                + (f"\n\n★★ 研究阶段收集的信息 (请基于以下信息来制定更精确的计划):\n{research_context}" if research_context else "")
                + f"{feedback_section}"
            ),
            user_prompt=(
                f"任务列表:\n{tasks_text}\n\n"
                f"全局要求(Requirements):\n{reqs_text}\n\n"
                + (f"【当前节点在任务树中的位置】:\n{bus_inventory}\n\n" if bus_inventory else "")
                + "请生成执行计划:"
            ),
            budget=self._budget,
            response_format="json",
        )

        try:
            steps = _safe_json(resp)
            if isinstance(steps, list) and steps:
                return self._build_plan(steps, enable_branching=enable_branching)
        except Exception as e:
            self._logger.warning(f"Plan gen failed: {e}")

        return self._fallback_plan(tasks)

    def _build_plan(self, steps: List[Dict], enable_branching: bool = False) -> PDDLPlan:
        actions = []
        for s in steps:
            scope_str = str(s.get("scope", "LOCAL")).upper()
            if scope_str not in ("LOCAL", "DELEGATION", "COORDINATION"):
                scope_str = "LOCAL"
            # ★ 分支关闭时，强制所有 scope 为 LOCAL
            if not enable_branching and scope_str in ("DELEGATION", "COORDINATION"):
                self._logger.info(f"分支关闭: {scope_str} → LOCAL")
                scope_str = "LOCAL"
            actions.append(PDDLAction(
                step_id=s.get("step_id", len(actions) + 1),
                name=s.get("name", f"step_{len(actions)+1}"),
                scope=ActionScope(scope_str),
                description=s.get("description", ""),
                params={
                    "goal": s.get("description", ""),
                    "bus_index": s.get("bus_index", ""),
                    "output_format": s.get("output_format", ""),
                    "references": s.get("references", []),
                    "applicable_requirements": s.get("applicable_requirements", []),
                },
                preconditions=s.get("preconditions", []),
                effects=[s.get("name", f"step_{len(actions)+1}") + "_done"],
                output_schema=s.get("output_format", ""),
                requirements=[str(r) for r in s.get("references", [])],
            ))
        complexity = (
            TaskComplexity.COMPOSITE
            if any(a.scope == ActionScope.DELEGATION for a in actions)
            else TaskComplexity.ATOMIC
        )
        return PDDLPlan(
            owner_node_id=self._config.node_id,
            complexity=complexity,
            actions=actions,
        )

    def _fallback_plan(self, tasks: List[Dict]) -> PDDLPlan:
        actions = []
        for i, t in enumerate(tasks):
            actions.append(PDDLAction(
                step_id=i + 1,
                name=t.get("bus_index", f"step_{i+1}"),
                scope=ActionScope.LOCAL,
                description=t.get("description", ""),
                params={
                    "goal": t.get("description", ""),
                    "bus_index": t.get("bus_index", f"output_{i+1}"),
                    "output_format": "text",
                    "references": ([actions[-1].params["bus_index"]] if actions else []),
                    "applicable_requirements": [],
                },
                preconditions=([actions[-1].name + "_done"] if actions else []),
                effects=[t.get("bus_index", f"step_{i+1}") + "_done"],
            ))
        return PDDLPlan(
            owner_node_id=self._config.node_id,
            complexity=TaskComplexity.ATOMIC,
            actions=actions,
        )

    # =====================================================================
    # Phase 5: 计划审查 (三重检查)
    # =====================================================================

    def review_plan(self, plan: PDDLPlan) -> List[str]:
        """
        检验Plan的准确性，从逻辑链正确(前后执行顺序)、前后依赖正确、步骤的输出格式与后续读取格式正确，三步检查。
        """
        errors: List[str] = []

        # 1. DELEGATION 必须有 COORDINATION
        if plan.delegation_actions and not plan.coordination_actions:
            errors.append("DELEGATION 存在但无 COORDINATION 同步点")

        # 2. preconditions 可达
        available = {"INITIAL"}
        for a in plan.actions:
            for p in a.preconditions:
                if str(p).strip() and str(p).strip() not in available:
                    errors.append(f"步骤 {a.name} 依赖 '{p}' 未产出")
            available.add(a.name)
            available.add(f"{a.name}_done")
            for e in a.effects:
                available.add(str(e).strip())

        # 3. bus_index 一致性 (已禁用硬性限制)
        # 允许外部引用 (如 'requirements', 'tasks' 或其他总线已有数据)，由 LLM 在 semantic 阶段把关
        pass

        # 4. DELEGATION 屏障
        deleg_names = {a.name for a in plan.actions if a.scope == ActionScope.DELEGATION}
        deleg_bus = {}  # name → bus_index
        for a in plan.actions:
            if a.scope == ActionScope.DELEGATION:
                deleg_bus[a.name] = a.params.get("bus_index", "")
        synced: set = set()
        for a in plan.actions:
            if a.scope == ActionScope.COORDINATION:
                for p in a.preconditions:
                    c = str(p).replace("_done", "").strip()
                    if c in deleg_names:
                        synced.add(c)
            if a.scope in (ActionScope.DELEGATION, ActionScope.LOCAL):
                for ref in a.params.get("references", []):
                    for dn, bi in deleg_bus.items():
                        if bi == ref and dn not in synced:
                            errors.append(
                                f"步骤 {a.name} 引用 DELEGATION {dn} 产出 '{ref}',"
                                f" 但 {dn} 尚未被 COORDINATION 同步"
                            )

        # 5. 最后一步必须是 LOCAL (整合汇编)
        if plan.actions:
            last = plan.actions[-1]
            if last.scope != ActionScope.LOCAL:
                errors.append(
                    f"计划最后一步 '{last.name}' 是 {last.scope.value}，"
                    f"但最后一步必须是 LOCAL 类型（用于整合所有产出为最终交付物）"
                )

        # 6. COORDINATION 必须有对应的 DELEGATION
        has_deleg = any(a.scope == ActionScope.DELEGATION for a in plan.actions)
        has_coord = any(a.scope == ActionScope.COORDINATION for a in plan.actions)
        if has_coord and not has_deleg:
            errors.append(
                "计划包含 COORDINATION 步骤但没有任何 DELEGATION 步骤。"
                "COORDINATION 仅用于收集异步分支(DELEGATION)的结果，"
                "如果所有步骤都是 LOCAL，则不需要 COORDINATION"
            )

        return errors

    async def review_plan_semantic(self, plan: PDDLPlan, node_tree_context: str = "", bus_metadata: str = "", batch_analysis: str = "", research_context: str = "") -> List[str]:
        """LLM 语义审查 — 传入完整计划 JSON"""

        # ★ 构建完整计划 JSON，让审查器能看到所有字段
        plan_json = json.dumps([
            {
                "step_id": a.step_id,
                "name": a.name,
                "scope": a.scope.value,
                "description": a.description,
                "bus_index": a.params.get("bus_index", ""),
                "output_format": a.params.get("output_format", ""),
                "references": a.params.get("references", []),
                "applicable_requirements": a.params.get("applicable_requirements", []),
                "preconditions": a.preconditions,
            }
            for a in plan.actions
        ], ensure_ascii=False, indent=2)

        # 收集 requirements 文本
        reqs = set()
        for a in plan.actions:
            for r in a.params.get("applicable_requirements", []):
                reqs.add(r)
        reqs_text = "\n".join(f"  - {r}" for r in reqs) if reqs else "  (无)"

        try:
            resp = await self._llm.complete_simple(
                system_prompt=(
                    "检验计划(Plan)的准确性，从以下几点进行检查:\n"
                    "1. 逻辑链正确 (前后执行顺序)\n"
                    "2. 前后依赖正确 (references引用的内容是否有被前置产出或总线已有数据提供)\n"
                    "3. 步骤的输出格式与后续读取格式正确 (如果使用了COORDINATION，其必须合并子节点的输出并上传到上级指定的bus_index)\n"
                    "4. 如果均为Local步骤则不需要进行同步操作(COORDINATION)，否则检验分支同步正确 (如果一个DELEGATION步骤A的产出被后续步骤B(非COORDINATION步骤)引用，它们之间**绝对必须**有一个COORDINATION步骤用于等待并收集A的结果)。\n"
                    "5. ★ 每步 applicable_requirements 只应包含与该步骤**直接相关**的要求。"
                    "例如：总任务要求'10道题'，步骤是'收集3道中等题'，则该步骤的 applicable_requirements 应为 '3道中等题'，而不是全局的 '10道题'。\n"
                    "6. ★ 如果提供了【总线已有数据】列表，则 references 中引用这些 bus_key 是合法的（它们是上一轮任务的产出，可通过 bus_query 读取）。\n"
                    "7. ★ 原子性/分批检查: 如果提供了【Phase3 分批分析结果】，计划必须【严格遵守】该分析结果：\n"
                    "   - 被标记为「需分批处理」的任务，计划中必须有对应的 chunk 步骤\n"
                    "   - 每个分批任务必须有前置步骤(总列表)和多个 chunk 步骤\n"
                    "- **绝对禁止偷懒！** 计划中每个步骤的 description 必须具体明确，不能使用模糊表述\n\n"
                    "要求：\n"
                    "如果前置规划没有问题可以直接使用，第一行必须精确且仅返回 'OK'。\n"
                    "如果前置规划存在严重问题必须重做，第一行必须精确且仅返回 'Redo'，从第二行开始列出具体的错误点（每行一个）。"
                ),
                user_prompt=(
                    f"目标: {self._config.goal[:200]}\n\n"
                    + (f"[节点树位置]:\n{node_tree_context}\n\n" if node_tree_context else "")
                    + (f"[总线已有数据]:\n{bus_metadata}\n\n" if bus_metadata else "")
                    + (f"{batch_analysis}\n\n" if batch_analysis else "")
                    + (f"[研究阶段收集的信息]:\n{research_context}\n\n" if research_context else "")
                    + f"[Requirements]:\n{reqs_text}\n\n"
                    f"完整计划 JSON:\n{plan_json}"
                ),
                budget=self._budget,
            )
            if resp:
                resp = resp.strip()
                lines = [l.strip() for l in resp.split("\n") if l.strip()]
                if not lines:
                    return []
                first_line = lines[0].upper()
                if "OK" in first_line and "NOT" not in first_line.upper() and "NO " not in first_line.upper():
                    return []
                elif "REDO" in first_line:
                    # 返回除 Redo 之外的所有行
                    return lines[1:6] if len(lines) > 1 else ["(模型指出需Redo，但未提供具体原因)"]
                else:
                    # 保险起见，如果模型既没有返回OK也没有返回Redo，检查是否包含"没问题"之类的字眼
                    text_upper = resp.upper()
                    if "没有问题" in resp or "符合要求" in resp or "正确" in resp and "错误" not in resp or "检验为" in resp and "OK" in resp:
                        return []
                    return lines[:5]
        except Exception as e:
            self._logger.warning(f"review_plan_semantic LLM 调用失败: {e}")
            # ★ LLM 调用失败时返回特殊标记，触发重规划而非静默通过
            return [f"(语义审查失败: {str(e)[:100]})"]

    # =====================================================================
    # Phase 6a: Skill 匹配 + Rewrite (组装结构化 Prompt)
    # =====================================================================

    async def match_skill(
        self, action: PDDLAction, templates_desc: str,
    ) -> Optional[str]:
        """
        根据 action 描述，从 Skill 模板列表中选择最匹配的 skill_id。
        由 Rewrite 阶段调用（不在 Plan 阶段），避免挤占 Plan 上下文。

        Returns:
            匹配到的 skill_id，或 None（纯文本推理，无需工具）
        """
        if not templates_desc or templates_desc == "No role templates available.":
            return None

        goal = action.params.get("goal", action.description)

        # ★ 提取有效 skill_id 列表，供验证
        valid_ids = set()
        if templates_desc:
            import re as _re
            for m in _re.finditer(r'^\s*-\s*(\w+):', templates_desc, _re.MULTILINE):
                valid_ids.add(m.group(1))

        try:
            resp = await self._llm.complete_simple(
                system_prompt=(
                    "你是 Skill 匹配器。根据当前要执行的任务，从可用的 Skill 模板列表中选择最合适的一个。\n"
                    "判断规则：\n"
                    "- 如果任务需要**读写文件、执行代码、联网搜索**等工具操作 → 选择对应 skill_id\n"
                    "- 如果任务是**纯文本推理**（如解释概念、设计题目、编写段落）且不需要工具 → 返回 null\n"
                    "- 注意: skill_id 必须是列表中存在的值，不要返回工具名（如 file_writer）\n\n"
                    f"有效的 skill_id: {list(valid_ids) if valid_ids else '[]'}\n\n"
                    '返回 JSON: {"skill_id": "xxx"} 或 {"skill_id": null}'
                ),
                user_prompt=(
                    f"[当前任务]:\n{goal[:300]}\n\n"
                    f"[可用 Skill 模板]:\n{templates_desc}"
                ),
                budget=self._budget,
                response_format="json",
            )
            if resp:
                r = _safe_json(resp)
                if isinstance(r, dict):
                    sid = r.get("skill_id")
                    if sid and isinstance(sid, str) and sid != "null":
                        # ★ 验证 skill_id 有效性
                        if valid_ids and sid not in valid_ids:
                            self._logger.warning(
                                f"match_skill 返回了无效的 skill_id: {sid}, "
                                f"有效值: {valid_ids}")
                            return None
                        return sid
        except Exception:
            pass
        return None

    def rewrite_prompt(
        self,
        action: Any,
        bus_data: dict,
        execution_state: dict,
        all_requirements: list,
        skills_desc: str = "",
        last_execute_and_answer: str = "",
        matched_skill: Any = None,
        round_summary: str = "",
    ) -> dict:
        """
        [Phase 5] 重写 Prompt: (Native Tool Calling 版本)
        不再包含 regex 原语，而是要求它调用工具或输出 [Output]:
        """
        goal = action.params.get("goal", action.description) if hasattr(action, "params") else ""
        app_reqs = action.params.get("applicable_requirements", []) if hasattr(action, "params") else []
        
        INLINE_THRESHOLD = 500
        ref_parts = []
        _seen = set()

        def _add_ref(key: str, content: str, bus_key: str = "") -> bool:
            fp = content[:200].strip()
            if fp in _seen:
                return False
            _seen.add(fp)
            full_bus_key = bus_key or key
            size = len(content)
            if size <= INLINE_THRESHOLD:
                ref_parts.append(f"{key} (bus_key: {full_bus_key}, {size} chars, inline):\n{content}")
            else:
                summary = content[:150].replace('\n', ' ').strip()
                ref_parts.append(
                    f"  - {key} (bus_key: {full_bus_key}, {size} chars)\n"
                    f"    summary: {summary}..."
                )
            return True

        references = action.params.get("references", []) if hasattr(action, "params") else []
        for ref in references:
            if ref in bus_data and bus_data[ref]:
                _add_ref(ref, bus_data[ref], bus_key=ref)
            elif ref in execution_state:
                content = self._extract_content(ref, execution_state[ref])
                if content:
                    _add_ref(ref, content, bus_key=ref)

        preconditions = getattr(action, "preconditions", [])
        for pc in preconditions:
            key = pc.replace("_done", "").strip()
            if key in execution_state and key not in references:
                content = self._extract_content(key, execution_state[key])
                if content:
                    _add_ref(key, content, bus_key=key)

        refs_text = "\n\n".join(ref_parts) if ref_parts else "[] (no dependencies)"
        reqs_text = "\n".join(f"{i+1}. {r}" for i, r in enumerate(app_reqs)) if app_reqs else "[]"
        fmt = (action.params.get("output_format", "") if hasattr(action, "params") else "") or getattr(action, "output_schema", "[]") or "[]"

        if matched_skill is not None:
            system_prompt = (
                f"{matched_skill.instructions}\n\n"
                f"[当前角色: {matched_skill.name}]\n"
                "原则要求：严格执行[Goal]中指定的任务，不超前执行关联任务。\n\n"
                "数据来源规则：\n"
                "- [References] 中包含前置数据的索引和摘要\n"
                "- 如需获取前置数据完整内容，请调用 bus_query 工具\n"
                "- 若需写入文件，推荐直接用 file_writer 工具并携带 bus_refs 参数\n\n"
                "输出规则：\n"
                "- 绝对禁止偷懒！必须一次性完整解答/生成目标要求的数据。\n"
                "- 使用完工具且信息充足后，必须在最终文本中以 `[Output]:` 开头直接输出所需的交付内容。\n\n"
                "【滑动窗口工作模式】 你将在多轮对话中工作。从第二轮开始，每轮你会收到：\n"
                "  1. [Goal/Requirements/References]: 原始任务(每轮不变)\n"
                "  2. [执行进展记忆]: 你之前输出的融合总结(已替换，非叠加)\n"
                "  3. [上一步操作]: 上一次工具调用的描述\n"
                "  4. [上一步结果]: 工具返回的原始内容\n\n"
                "每轮输出规范：\n"
                "A. 先输出融合总结(3-5句话): 将[执行进展记忆]的内容与[上一步结果]的新信息合并，"
                "产出一份覆盖式的新摘要。这份总结将直接替换下一轮的[执行进展记忆]。\n"
                "B. 然后决定: 调用工具继续执行 或 以 `[Output]:` 开头输出最终交付成果。\n\n"
                "异常处理与人类协助策略：\n"
                "- 遇到失败时，鼓励你先自主探索和排查（换参数、查日志、检索信息等）。\n"
                "- 但如果经过充分尝试后，仍然无法解决问题（如服务始终不可达、缺少必要的凭证或配置信息等），"
                "应当调用 human_ask 工具请求人类协助，而不是无限重试同一个失败操作。\n"
                "- 调用 human_ask 时，清晰描述：失败了什么、你已经尝试了哪些方法、错误信息是什么、你需要人类提供什么信息。\n"
            )
            skills_section = f"当前角色: {matched_skill.name} ({getattr(matched_skill, 'skill_id', '')})"
        else:
            system_prompt = (
                "你是精确执行器。严格按照指令和角色完成任务。\n"
                "原则要求：务必严格且仅执行[Goal]中指定的任务，绝对不允许超前执行关联任务。\n\n"
                "数据来源规则：\n"
                "- [References] 中包含前置数据的索引和摘要\n"
                "- 如需获取完整数据，调用 bus_query 工具\n\n"
                "输出规则：\n"
                "- 绝对禁止偷懒！必须一次性完整生成目标要求的数据。\n"
                "- 得到足够信息后，请以 `[Output]:` 开头输出最终文案结果，不再调用工具。\n\n"
                "【滑动窗口工作模式】 你将在多轮对话中工作。从第二轮开始，每轮你会收到：\n"
                "  1. [Goal/Requirements/References]: 原始任务(每轮不变)\n"
                "  2. [执行进展记忆]: 你之前输出的融合总结(已替换，非叠加)\n"
                "  3. [上一步操作]: 上一次工具调用的描述\n"
                "  4. [上一步结果]: 工具返回的原始内容\n\n"
                "每轮输出规范：\n"
                "A. 先输出融合总结(3-5句话): 将[执行进展记忆]的内容与[上一步结果]的新信息合并，"
                "产出一份覆盖式的新摘要。这份总结将直接替换下一轮的[执行进展记忆]。\n"
                "B. 然后决定: 调用工具继续执行 或 以 `[Output]:` 开头输出最终交付成果。\n\n"
                "异常处理与人类协助策略：\n"
                "- 遇到失败时，鼓励你先自主探索和排查（换参数、查日志、检索信息等）。\n"
                "- 但如果经过充分尝试后，仍然无法解决问题（如服务始终不可达、缺少必要的凭证或配置信息等），"
                "应当调用 human_ask 工具请求人类协助，而不是无限重试同一个失败操作。\n"
                "- 调用 human_ask 时，清晰描述：失败了什么、你已经尝试了哪些方法、错误信息是什么、你需要人类提供什么信息。\n"
            )
            skills_section = (skills_desc or "无")

        user_prompt = (
            f"[Goal]:\n{goal}\n\n"
            f"[Requirements]:\n{reqs_text}\n\n"
            f"[References] (前置数据):\n{refs_text}\n\n"
            f"[Output_format]:\n{fmt}\n\n"
            f"[skills]:\n{skills_section}\n\n"
            f"请执行任务。如果需要信息请调用内置工具。若无需工具或信息已充足，请直接输出最终交付成果，以 `[Output]:` 为前缀。"
        )
        return {"system_prompt": system_prompt, "user_prompt": user_prompt}

    # =====================================================================
    # Phase 6b: Execute
    # =====================================================================

    async def execute_llm(
        self, system_prompt: str, user_prompt: str,
        messages: list = None, tools: list = None
    ) -> Any:
        MAX_PROMPT_CHARS = 60000
        total = len(system_prompt) + len(user_prompt)
        if total > MAX_PROMPT_CHARS:
            allowed_user = MAX_PROMPT_CHARS - len(system_prompt) - 200
            if allowed_user < 2000:
                system_prompt = system_prompt[:8000] + "\n\n[...系统提示已截断...]"
                allowed_user = MAX_PROMPT_CHARS - len(system_prompt) - 200
            user_prompt = user_prompt[:max(allowed_user, 2000)] + "\n\n[...内容已截断，请基于以上信息作答...]"
            
        from mas.llm.client import LLMRequest
        req = LLMRequest(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            messages=messages or [],
            tools=tools
        )
        return await self._llm.complete(req, budget=self._budget)

    # =====================================================================
    # Phase 6c: 步骤结果检查
    # =====================================================================

    def check_step_result(self, action: PDDLAction, result: Any) -> Dict[str, Any]:
        if result is None:
            return {"ok": False, "has_data": False, "is_partial": False, "issue": "None"}
        if isinstance(result, str):
            ok = bool(result.strip())
            return {"ok": ok, "has_data": ok, "is_partial": False, "issue": ""}
        if not isinstance(result, dict):
            return {"ok": True, "has_data": True, "is_partial": False, "issue": ""}
            
        st = result.get("status", "")
        if st == "DISPATCHED":
            return {"ok": True, "has_data": False, "is_partial": False, "issue": ""}

        has_err = bool(result.get("error"))
        content = self._extract_content(action.name, result)
        if has_err and content:
            return {"ok": True, "has_data": True, "is_partial": True,
                    "issue": f"partial: {result.get('error','')[:80]}"}
        if has_err:
            return {"ok": False, "has_data": False, "is_partial": False,
                    "issue": f"error: {result.get('error','')[:100]}"}
        if result.get("status") == "PARTIAL" and content:
            return {"ok": True, "has_data": True, "is_partial": True, "issue": "partial"}
        return {"ok": bool(content), "has_data": bool(content), "is_partial": False, "issue": ""}

    async def check_step_quality(
        self, action: PDDLAction, result: Any,
    ) -> Dict[str, Any]:
        """LLM 质量检查: 验证步骤输出是否满足目标、要求和格式。
        
        Returns:
            {"pass": bool, "feedback": str, "severity": "ok"|"minor"|"major"}
        """
        content = self._extract_content(action.name, result)
        if not content or len(content.strip()) < 50:
            # ★ 工具操作型步骤可能不产生文本内容，检查是否有成功的工具调用
            has_tool_success = False
            if isinstance(result, dict):
                tool_results = result.get("tool_results", [])
                if isinstance(tool_results, list) and tool_results:
                    has_tool_success = any(
                        tr.get("status") != "error" and tr.get("result")
                        for tr in tool_results if isinstance(tr, dict)
                    )
            # 检查 output_format 是否表明此步骤无需文本输出
            output_fmt = action.params.get("output_format", "")
            fmt_lower = (output_fmt or "").lower()
            no_text_expected = any(kw in fmt_lower for kw in
                                  ("确认", "无需输出", "无需文本", "confirmation", "no output"))
            if has_tool_success or no_text_expected:
                return {"pass": True, "feedback": "", "severity": "ok"}
            if not content:
                return {"pass": False, "feedback": "无有效输出内容", "severity": "major"}

        # 构建检查上下文
        desc = action.description or action.name
        reqs = action.params.get("applicable_requirements", [])
        output_fmt = action.params.get("output_format", "")
        refs = action.params.get("references", [])
        bus_index = action.params.get("bus_index", "")

        # 输出摘要 (限制长度以节省 token)
        total_len = len(content)
        excerpt = content[:1500]
        is_truncated = total_len > 1500
        if is_truncated:
            excerpt += f"\n\n[★ 以上为截取的前1500字，完整输出共 {total_len} 字]"

        reqs_text = "\n".join(f"  - {r}" for r in reqs) if reqs else "  (无特定要求)"
        refs_text = ", ".join(refs) if refs else "(无)"

        try:
            resp = await self._llm.complete_simple(
                system_prompt=(
                    "你是输出质量检查器。判断步骤的实际输出是否达到预期目标。\n"
                    "返回 JSON: {\"pass\": true/false, \"feedback\": \"具体问题描述\", "
                    "\"severity\": \"ok\"|\"minor\"|\"major\"}\n\n"
                    "评判标准:\n"
                    "1. 是否完成了描述中要求的核心任务\n"
                    "2. 是否满足了 applicable_requirements 中的每一条\n"
                    "3. 输出格式是否符合 output_format 的要求\n"
                    "4. 内容质量是否足够(不是占位符、不是空话、有实际信息)\n\n"
                    "★★ 极重要: 你看到的输出可能是截断后的部分内容！\n"
                    "如果输出末尾标注了'[★ 以上为截取的前N字，完整输出共M字]'，\n"
                    "这说明实际输出比你看到的长得多，内容是完整的，只是展示时被截断了。\n"
                    "在这种情况下，绝对不要因为'看起来不完整'或'内容突然中断'判 major！\n"
                    "只基于你能看到的部分来判断内容的方向和质量是否正确。\n\n"
                    "severity 级别:\n"
                    "- ok: 输出达标(内容方向正确、格式正确、质量足够)\n"
                    "- minor: 有小瑕疵但核心内容完整，可以接受\n"
                    "- major: 严重不达标(完全跑题、格式完全错误、内容是空话/占位符)"
                ),
                user_prompt=(
                    f"步骤目标: {desc}\n"
                    f"bus_index: {bus_index}\n"
                    f"output_format: {output_fmt}\n"
                    f"references: {refs_text}\n"
                    f"要求:\n{reqs_text}\n\n"
                    f"实际输出(共{total_len}字{', 已截断' if is_truncated else ''}):\n{excerpt}"
                ),
                response_format="json",
            )
            import json
            check = json.loads(resp) if isinstance(resp, str) else resp
            return {
                "pass": check.get("pass", True),
                "feedback": check.get("feedback", ""),
                "severity": check.get("severity", "ok"),
            }
        except Exception as e:
            self._logger.warning(f"Quality check failed: {e}")
            return {"pass": True, "feedback": "", "severity": "ok"}

    # =====================================================================
    # Phase 7: 结果综合
    # =====================================================================

    async def synthesize_result(
        self, execution_state: Dict[str, Any],
    ) -> Dict[str, Any]:
        """模板引用综合: 摘要送 LLM，长内容通过 <<step>> 引用注入"""
        self._emit(ProgressEvent.SYNTHESIZING, "综合所有步骤结果...")

        ref_map: Dict[str, str] = {}
        summaries: List[str] = []
        failed_info: List[str] = []
        written_files: List[str] = []  # ★ 追踪已写入的文件

        for name, result in execution_state.items():
            content = self._extract_content(name, result)

            # ★ 检查此步骤是否写入了文件
            if isinstance(result, dict) and result.get("tool_results"):
                for tr in result["tool_results"]:
                    if (tr.get("tool") == "file_writer" and
                            isinstance(tr.get("result"), str) and "ok" in tr["result"]):
                        # 从 result 字符串中提取文件路径
                        import re as _re
                        path_match = _re.search(r"'path':\s*'([^']+)'", tr["result"])
                        if path_match:
                            written_files.append(path_match.group(1))

            if not content or len(content.strip()) < 50:
                # ★ 检查是否有成功的 file_writer 工具调用 — 如果有，不算失败
                has_file_write_success = bool(written_files) and any(
                    isinstance(result, dict) and result.get("tool_results") and
                    any(tr.get("tool") == "file_writer" and "ok" in str(tr.get("result", ""))
                        for tr in result.get("tool_results", []) if isinstance(tr, dict))
                    for _ in [True]  # just to evaluate expression
                )
                if has_file_write_success:
                    # 文件已写入成功，用写入信息替代内容
                    file_info = ", ".join(written_files[-3:])  # 最近3个文件
                    content = f"文件已成功写入: {file_info}"
                    ref_map[name] = content
                    summaries.append(f"[{name}] ✅ {content}")
                    continue
                if isinstance(result, dict):
                    err = result.get("error", "")
                    if content and len(content.strip()) < 50:
                        failed_info.append(f"- **{name}**: 输出过短({len(content.strip())}字)，未有效完成")
                    elif err:
                        failed_info.append(f"- **{name}**: {err[:150]}")
                    else:
                        failed_info.append(f"- **{name}**: 无有效输出")
                continue
            ref_map[name] = content
            if len(content) <= 200:
                summaries.append(f"[{name}] (内联):\n{content}")
            else:
                # ★ 不展示预览内容，只给引用标记 + 字数
                # 避免 LLM 同时写出预览内容和引用标记导致重复
                summaries.append(
                    f"[{name}] ({len(content)}字, 使用引用: <<{name}>>)"
                )

        if not ref_map:
            failure_report = "\n".join(failed_info) if failed_info else "无有效结果"
            return {"status": "FAILURE", "output": f"所有步骤均未产出有效结果:\n{failure_report}",
                    "node_id": self._config.node_id}
        if len(ref_map) == 1 and not failed_info and not written_files:
            return {"status": "SUCCESS", "output": list(ref_map.values())[0],
                    "node_id": self._config.node_id, "steps_completed": 1}

        # ★ 如果有文件被写入，调整综合策略
        file_info = ""
        if written_files:
            file_list = "\n".join(f"  - {f}" for f in written_files)
            file_info = (
                f"\n\n注意：以下文件已在执行过程中被创建/写入:\n{file_list}\n"
                "如果用户要求的是文件输出，最终答案应告知用户文件路径，"
                "不需要重复输出文件中已有的全部内容。"
            )

        avail = [f"<<{n}>>" for n, c in ref_map.items() if len(c) > 200]
        try:
            resp = await self._llm.complete_simple(
                system_prompt=(
                    "将各步骤输出组织为结构清晰的 Markdown 最终答案。\n"
                    "要求：\n"
                    "- 输出必须是纯 Markdown 格式，便于人类阅读\n"
                    "- 如果步骤产出中包含 JSON 数据，必须将其转换为 Markdown 格式\n"
                    "- 绝对不要在最终输出中保留原始 JSON 代码块\n"
                    "- ★ 如果任务产出了文件，最终答案应简要说明完成了什么并告知文件路径\n"
                    "- ★ 不要将已写入文件的内容再次全文重复输出\n"
                    "- ★ 使用 <<步骤名>> 引用长内容时，直接放置引用标记即可\n"
                    "- ★ 绝对不要在引用标记前后重复写出该引用的任何内容片段\n"
                    "- ★ 引用标记会由系统自动展开为完整内容，你只需要组织结构\n"
                    f"可用引用: {', '.join(avail) if avail else '(无)'}"
                    f"{file_info}"
                ),
                user_prompt=(
                    f"任务: {self._config.goal[:200]}\n\n"
                    f"步骤产出:\n{''.join(summaries)}"
                ),
                budget=self._budget,
            )
        except Exception:
            resp = "\n\n".join(f"## {n}\n{c}" for n, c in ref_map.items())

        output = re.sub(r'<<([^>]+)>>', lambda m: ref_map.get(m.group(1).strip(), m.group(0)), resp)

        # ★ 后处理: 将残留的 JSON 代码块转换为 Markdown
        output = self._convert_json_blocks_to_markdown(output)

        # 如果有失败的步骤，在输出末尾附上失败报告
        if failed_info:
            failure_section = (
                "\n\n---\n\n"
                "⚠️ **以下步骤执行失败，未包含在上述输出中：**\n"
                + "\n".join(failed_info)
            )
            output += failure_section
            return {"status": "PARTIAL", "output": output,
                    "node_id": self._config.node_id,
                    "steps_completed": len(ref_map),
                    "steps_failed": len(failed_info)}

        return {"status": "SUCCESS", "output": output,
                "node_id": self._config.node_id, "steps_completed": len(ref_map)}

    # =====================================================================
    # 数据格式处理
    # =====================================================================

    def _convert_json_blocks_to_markdown(self, text: str) -> str:
        """
        检测文中的 JSON 代码块和内联 JSON，转换为可读的 Markdown 格式。
        仅在最终输出阶段调用，不影响 bus 中的结构化数据。
        """
        # 1. 处理 ```json ... ``` 代码块
        def _replace_json_codeblock(m: re.Match) -> str:
            raw = m.group(1).strip()
            try:
                data = json.loads(raw)
                return self._json_data_to_markdown(data)
            except (json.JSONDecodeError, ValueError):
                return m.group(0)  # 解析失败，保留原样

        text = re.sub(
            r'```json\s*\n(.*?)\n\s*```',
            _replace_json_codeblock,
            text,
            flags=re.DOTALL,
        )

        # 2. 处理裸 JSON 数组 (以 [ 开头, ] 结尾, 前后是空行或行首)
        def _replace_bare_json(m: re.Match) -> str:
            raw = m.group(1).strip()
            try:
                data = json.loads(raw)
                if isinstance(data, (list, dict)):
                    return "\n" + self._json_data_to_markdown(data) + "\n"
            except (json.JSONDecodeError, ValueError):
                pass
            return m.group(0)

        # 匹配从行首开始的 JSON 数组或对象 (至少 100 字符, 避免误匹配短 JSON)
        text = re.sub(
            r'\n\s*(\[[\s\S]{100,}?\])\s*\n',
            _replace_bare_json,
            text,
        )
        text = re.sub(
            r'\n\s*(\{[\s\S]{100,}?\})\s*\n',
            _replace_bare_json,
            text,
        )

        return text

    def _json_data_to_markdown(self, data: Any) -> str:
        """将 JSON 数据结构转换为 Markdown 文本"""
        if isinstance(data, list):
            return self._json_array_to_md(data)
        elif isinstance(data, dict):
            return self._json_obj_to_md(data)
        else:
            return str(data)

    def _json_array_to_md(self, arr: list) -> str:
        """JSON 数组 → Markdown 编号列表"""
        parts: List[str] = []
        for i, item in enumerate(arr, 1):
            if isinstance(item, dict):
                # 智能提取标题字段
                title = (
                    item.get("title") or item.get("name") or
                    item.get("问题") or item.get("problem_name") or
                    item.get("id", "")
                )
                header = f"**{i}. {title}**" if title else f"**{i}.**"
                lines = [header]

                for k, v in item.items():
                    if k in ("title", "name", "id", "问题", "problem_name"):
                        continue  # 已用作标题
                    if isinstance(v, dict):
                        lines.append(f"  - **{k}**:")
                        for dk, dv in v.items():
                            lines.append(f"    - {dk}: {dv}")
                    elif isinstance(v, list):
                        lines.append(f"  - **{k}**: {', '.join(str(x) for x in v)}")
                    else:
                        lines.append(f"  - **{k}**: {v}")

                parts.append("\n".join(lines))
            else:
                parts.append(f"{i}. {item}")

        return "\n\n".join(parts)

    def _json_obj_to_md(self, obj: dict) -> str:
        """JSON 对象 → Markdown 段落"""
        lines: List[str] = []
        for k, v in obj.items():
            if isinstance(v, dict):
                lines.append(f"### {k}")
                for dk, dv in v.items():
                    lines.append(f"- **{dk}**: {dv}")
            elif isinstance(v, list):
                lines.append(f"### {k}")
                for item in v:
                    if isinstance(item, dict):
                        lines.append(self._json_obj_to_md(item))
                    else:
                        lines.append(f"- {item}")
            else:
                lines.append(f"- **{k}**: {v}")
        return "\n".join(lines)

    # =====================================================================
    # ReAct: 评估 + 恢复
    # =====================================================================

    async def evaluate_execution(self, state: Dict[str, Any]) -> Dict[str, Any]:
        completed, failed, partial, issues = [], [], [], []
        for name, result in state.items():
            content = self._extract_content(name, result)
            st = result.get("status", "") if isinstance(result, dict) else ""
            err = result.get("error", "") if isinstance(result, dict) else ""
            
            if content and len(content.strip()) >= 50:
                # 有实质性内容(至少 50 字)
                completed.append(name)
                if st in ("PARTIAL", "FAILURE"):
                    partial.append(name)
            elif content and len(content.strip()) < 50:
                # 内容太短，视为无效结果
                failed.append(name)
                issues.append(f"{name}: 输出过短({len(content.strip())}字)，疑似未实际完成")
            else:
                failed.append(name)
                issues.append(f"{name}: {err[:100] or '无数据'}")

        if not failed:
            return {"quality": "GOOD", "completed_steps": completed,
                    "failed_steps": [], "partial_steps": partial,
                    "issues": issues, "suggestion": "accept"}
        if not completed:
            return {"quality": "FAILED", "completed_steps": [],
                    "failed_steps": failed, "partial_steps": partial,
                    "issues": issues, "suggestion": "replan"}
        return {"quality": "PARTIAL", "completed_steps": completed,
                "failed_steps": failed, "partial_steps": partial,
                "issues": issues, "suggestion": "retry"}

    async def plan_recovery(
        self, failed_steps: List[str], issues: List[str],
        state: Dict[str, Any],
        plan: "PDDLPlan | None" = None,
        bus: "ContextBus | None" = None,
    ) -> List[PDDLAction]:
        """为失败的步骤生成恢复计划，包含完整的上下文和 bus 数据"""
        recovery = []
        # 从当前计划中找到失败步骤的原始信息
        original_actions = {}
        if plan:
            for a in plan.actions:
                original_actions[a.name] = a

        for i, name in enumerate(failed_steps[:3]):
            issue = issues[i] if i < len(issues) else "未知原因"
            # ★ 防止 recovery_recovery_... 递归命名
            clean_name = name
            while clean_name.startswith("recovery_"):
                clean_name = clean_name[len("recovery_"):]
            original = original_actions.get(name) or original_actions.get(clean_name)

            # ★ 智能上下文: 查询 bus 中是否有该步骤的部分产出
            bus_context = ""
            partial_refs = []
            is_timeout = "超时" in issue or "TIMEOUT" in issue.upper()

            if bus:
                try:
                    # 查找相关的 bus 数据
                    related_data = bus.query_tasks(clean_name)
                    if not related_data:
                        # 尝试用 bus_index 查找
                        bi = (original.params.get("bus_index", "") if original else "")
                        if bi:
                            related_data = {k: v for k, v in bus.get_all_tasks().items() if bi in k}

                    if related_data:
                        parts = []
                        for k, v in list(related_data.items())[:5]:
                            val = v.get("value", "") if isinstance(v, dict) else str(v)
                            if val and len(str(val)) > 20:
                                parts.append(f"[{k}]: {str(val)[:500]}")
                                partial_refs.append(k)
                        if parts:
                            bus_context = "\n已有的部分产出 (来自总线):\n" + "\n".join(parts)
                except Exception:
                    pass

            if original:
                if is_timeout and bus_context:
                    # ★ 超时 + 有部分产出 → 基于已有内容补充
                    desc = (
                        f"基于已有的部分产出补充完成: {original.description}\n"
                        f"上次失败原因: {issue}\n"
                        f"{bus_context}"
                    )
                else:
                    desc = (
                        f"重试执行: {original.description}\n"
                        f"上次失败原因: {issue}"
                    )
                    if bus_context:
                        desc += f"\n{bus_context}"

                refs = original.params.get("references", []) + partial_refs

                recovery.append(PDDLAction(
                    step_id=900 + i, name=f"recovery_{clean_name}",
                    scope=ActionScope.LOCAL,
                    description=desc,
                    params={
                        "goal": original.params.get("goal", original.description),
                        "bus_index": original.params.get("bus_index", clean_name),
                        "output_format": original.params.get("output_format", ""),
                        "references": refs,
                        "applicable_requirements": original.params.get("applicable_requirements", []),
                    },
                    preconditions=[], effects=[f"recovery_{clean_name}_done"],
                    output_schema=original.output_schema,
                ))
            else:
                # 无法找到原始步骤信息，使用基础信息
                desc = f"重试 {clean_name}: {issue[:80]}"
                if bus_context:
                    desc += f"\n{bus_context}"
                recovery.append(PDDLAction(
                    step_id=900 + i, name=f"recovery_{clean_name}",
                    scope=ActionScope.LOCAL,
                    description=desc,
                    params={"goal": f"重试 {clean_name}", "bus_index": clean_name,
                            "references": partial_refs},
                    preconditions=[], effects=[f"recovery_{clean_name}_done"],
                ))
        return recovery

    # =====================================================================
    # 结果清洗LLM
    # =====================================================================

    async def clean_executor_output(self, raw_output: str, task_desc: str, depth: int) -> str:
        """
        对执行器的最终输出进行格式清洗:
        ★ 质量检查已由 check_step_quality 在步骤级别处理（拥有完整上下文）
        此处仅做格式清洗 — 去除多余的客套话或标签
        """
        if not raw_output or len(raw_output.strip()) < 10:
            return raw_output

        # ── Phase 2: 格式清洗 ──
        self._emit(ProgressEvent.LLM_CALLING, "清洗执行器输出格式...")
        try:
            resp = await self._llm.complete_simple(
                system_prompt=(
                    "你是输出格式清洗器。你的任务是接收执行器生成的原始文本，并严格按照其【原任务的目标与要求】进行清洗。\n\n"
                    "清洗规则：\n"
                    "1. 去除所有的前置客套话（如'好的，以下是...'、'根据要求生成...'，'这里是'）\n"
                    "2. 去除所有的后置总结陈词\n"
                    "3. 去除系统内部的标签，如 [output]: 及其前缀\n"
                    "4. ★ 严格遵守并输出符合任务明确要求的指定格式。例如：\n"
                    "   - 如果任务要求纯 JSON 输出，请确保只返回标准的 JSON 字符串，不带任何 Markdown 包裹\n"
                    "   - 如果任务要求 Markdown 格式，不要返回 JSON，除非专门要求 JSON 格式的 Markdown 代码块\n"
                    "   - 如果任务要求纯文本或 CSV，不要带有任何额外文字或解释\n"
                    "5. 除非原意是要包含 markdown 的代码块，否则请根据任务要求保留最干净的格式。\n"
                    "6. 绝对不要改变原输出的核心信息和数据，只做结构和格式的修剪！\n"
                    "直接返回清洗后的最终内容，不要有任何其他解释。"
                ),
                user_prompt=f"【原任务描述】\n{task_desc}\n\n【所处任务树层级】\nLevel {depth}\n\n【原始输出内容】\n{raw_output}",
                budget=self._budget
            )
            if resp and resp.strip():
                return resp.strip()
        except Exception as e:
            self._logger.warning(f"输出清洗失败: {e}")
        return raw_output

    def _extract_content(self, step_name: str, step_result: Any) -> str:
        """从步骤结果提取有意义文本"""
        if step_result is None:
            return ""
        if isinstance(step_result, str):
            return step_result
        if not isinstance(step_result, dict):
            return str(step_result)[:500]

        st = step_result.get("status", "")
        if st in ("DISPATCHED", "TIMEOUT", "CANCELLED", "KILLED", "ESCALATED"):
            return ""

        # 有 error 且无其他数据
        if step_result.get("error"):
            for k in ("output", "llm_output", "content"):
                if step_result.get(k):
                    break
            else:
                return ""

        for key in ("output", "llm_output", "content"):
            val = step_result.get(key)
            if isinstance(val, str) and val.strip():
                return self._strip_output_tag(val)
            if isinstance(val, dict):
                # ★ 不加 [key]: 前缀，避免系统标签泄露到用户内容
                parts = []
                for k, v in val.items():
                    c = self._extract_content(k, v)
                    if c and len(c.strip()) > 0:
                        parts.append(c)
                if parts:
                    return "\n\n".join(parts)

        synced = step_result.get("synced_results")
        if isinstance(synced, dict):
            # ★ 干净拼接子分支内容，不带系统索引前缀
            parts = []
            for k, v in synced.items():
                c = self._extract_content(k, v)
                if c and len(c.strip()) > 0:
                    parts.append(c[:2000])
            if parts:
                return "\n\n".join(parts)

        # 降级: 从 tool_results 提取工具执行摘要
        tool_results = step_result.get("tool_results")
        if isinstance(tool_results, list) and tool_results:
            parts = []
            for tr in tool_results:
                tool_name = tr.get("tool", "unknown")
                result_str = str(tr.get("result", ""))[:1000]
                parts.append(f"工具 {tool_name}: {result_str}")
            if parts:
                return "\n".join(parts)

        return ""

    @staticmethod
    def _strip_output_tag(text: str) -> str:
        """去除 LLM 输出中的 [output]: 前缀标记"""
        import re
        # 匹配开头的 [output]: 或 [output] : (可能有空格/换行)
        stripped = re.sub(r'^\s*\[output\]\s*:\s*\n?', '', text, count=1, flags=re.IGNORECASE)
        return stripped.strip() if stripped != text else text

    @property
    def token_budget(self) -> NodeTokenBudget:
        return self._budget