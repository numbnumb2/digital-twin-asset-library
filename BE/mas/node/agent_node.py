"""
mas.node.agent_node
====================
Agent 节点 — 系统的执行单元。

职责: 编排 7 阶段流程，管理 Bus 交互，派遣子分支。
推理逻辑委托给 ReasoningEngine。

七阶段流程:
1. 意图提取    → tasks 存入 bus
2. 要求提取    → requirements 存入 bus
3. Judge       → 判断每个 task 的物理原子性
4. Plan        → 生成执行计划 (含 bus_index/output_format/references)
5. Review      → 三重审查
6. Execute     → 逐步执行 (Rewrite → Execute → Upload)
7. Upload      → 最终结果上传 bus

Bus 树结构:
  ROOT: "初始prompt"
  ├── {node_id}:tasks          → [{task_1}, {task_2}]
  ├── {node_id}:requirements   → ["约束1", "约束2"]
  ├── {node_id}:{bus_index_1}  → step 1 的产出
  ├── {node_id}:{bus_index_2}  → step 2 的产出
  ├── {node_id}:_output        → 最终综合输出
  └── {node_id}:_manifest      → 索引清单
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from typing import Any, Callable, Dict, List, Optional, Set

from mas.core.enums import (
    ActionScope, BusTopic, ContextCategory, InitMode,
    NodeRole, NodeState, ProgressEvent, TaskComplexity,
)
from mas.core.protocols import (
    EventEnvelope, NodeConfig, NodeRegistration,
    PDDLAction, PDDLPlan, ProgressCallback, _new_id,
)
from mas.context.context_bus import ContextBus
from mas.context.context_branch import ContextBranch
from mas.reasoning.engine import ReasoningEngine
from mas.skills.registry import SkillsRegistry, get_role_template
from mas.tools.base import LocalToolFactory
from mas.llm.client import LLMClient
from mas.llm.token_budget import NodeTokenBudget


logger = logging.getLogger(__name__)


class AgentNode:
    """
    Agent 节点 — 递归执行单元。

    System 节点和 Branch 节点共用此类，通过 NodeConfig.role 区分行为。
    """

    _REF_PATTERN = re.compile(r'<<([^>]+)>>')

    def __init__(
        self,
        config: NodeConfig,
        bus: ContextBus,
        skills_registry: SkillsRegistry,
        llm_client: LLMClient,
        tool_factory: Optional[LocalToolFactory] = None,
        progress_callback: Optional[ProgressCallback] = None,
    ):
        self.config = config
        self.bus = bus
        self._skills = skills_registry
        self._llm_client = llm_client
        self._tool_factory = tool_factory or LocalToolFactory()
        self._progress = progress_callback

        # 私有状态
        self._state = NodeState.PENDING
        self._ctx_branch = ContextBranch(owner_node_id=config.node_id)
        self._token_budget = NodeTokenBudget()
        self._reasoning = ReasoningEngine(
            config=config, ctx=self._ctx_branch, llm=llm_client,
            skills=skills_registry, budget=self._token_budget,
            progress=progress_callback,
        )

        # 执行状态
        self._execution_state: Dict[str, Any] = {}  # step_name → result
        self._active_children: Dict[str, asyncio.Task] = {}
        self._child_results: Dict[str, Any] = {}
        self._plan: Optional[PDDLPlan] = None
        self._tasks: List[Dict[str, str]] = []
        self._requirements: List[str] = []
        self._cancellation_event = asyncio.Event()

        # 基础设施
        self._heartbeat_task: Optional[asyncio.Task] = None
        self._debug_prompt_counter = 0  # debug prompt dump 计数器
        self._subscription_ids: List[str] = []
        self._escalation_queue: asyncio.Queue = asyncio.Queue()
        self._logger = logging.getLogger(f"AgentNode.{config.node_id}")

    # =====================================================================
    # 公共属性
    # =====================================================================

    @property
    def node_id(self) -> str:
        return self.config.node_id

    @property
    def state(self) -> NodeState:
        return self._state

    @property
    def is_system(self) -> bool:
        return self.config.role == NodeRole.SYSTEM

    def _emit(self, event: ProgressEvent, detail: str = "") -> None:
        if self._progress:
            self._progress(self.node_id, event, detail, self.config.depth)

    def _resolve_skill_template(self):
        """
        从 SkillsRegistry 中解析当前节点匹配的 Skill 模板。
        
        匹配策略:
        1. config.instructions 中包含某模板的 instructions 前缀 → 精确匹配
        2. 遍历所有模板，检查 skill_id 是否出现在 config 中 → 模糊匹配
        
        Returns:
            RoleTemplate | None
        """
        if not hasattr(self._skills, '_templates') or not self._skills._templates:
            return None
            
        node_instructions = self.config.instructions or ""
        
        # 精确匹配: instructions 文本包含模板的 instructions
        for tmpl in self._skills.list_templates():
            if tmpl.instructions and tmpl.instructions.strip():
                # 取首行作为指纹比较
                tmpl_fingerprint = tmpl.instructions.strip().split('\n')[0][:50]
                if tmpl_fingerprint and tmpl_fingerprint in node_instructions:
                    return tmpl
        
        # 模糊匹配: skill_id 出现在 display_name 或 goal 中
        goal_lower = (self.config.goal or "").lower()
        for tmpl in self._skills.list_templates():
            if tmpl.skill_id.lower() in goal_lower:
                return tmpl
        
        return None

    # =====================================================================
    # 主入口: 7 阶段流程
    # =====================================================================

    async def run(self) -> Dict[str, Any]:
        """
        Phase 1: 意图提取 → 存 bus
        Phase 2: 要求提取 → 存 bus
        Phase 3: Judge (物理原子性)
        Phase 4: Plan (执行计划)
        Phase 5: Review (三重审查)
        Phase 6: Execute (Rewrite → Execute → Upload, 含 ReAct)
        Phase 7: 最终 Upload
        """
        max_react_rounds = min(self.config.max_retries, 3)

        try:
            # ── Phase 0: 初始化 ──
            self._emit(ProgressEvent.NODE_STARTED,
                       f"节点 [{self.node_id}] 启动, 目标: {self.config.goal[:200]}")
            await self._initialize()
            self._heartbeat_task = asyncio.create_task(self._heartbeat_loop())

            # ── Phase 1-3: 综合评估 (意图、约束、原子性) ──
            await self._set_state(NodeState.ASSESSING)

            bus_metadata = self.bus.build_metadata_only_summary(max_entries=15)
            goal_with_context = self.config.goal
            if self.config.depth > 0:
                tree_ctx = self.bus.build_node_tree_context(self.node_id)
                if tree_ctx:
                    goal_with_context = f"{tree_ctx}\n\n[当前任务]\n{self.config.goal}"

            templates_desc = self._skills.describe_templates_for_prompt() if self._skills else ""

            assessment = await self._reasoning.assess_task(
                goal_with_context,
                depth=self.config.depth,
                bus_inventory=bus_metadata,
                skills_desc=templates_desc,
            )

            self._tasks = assessment.get("tasks", [])
            if not isinstance(self._tasks, list) or not self._tasks:
                self._tasks = [{"task_id": "task_1", "description": self.config.goal, "bus_index": "main_output"}]
                
            self._requirements = assessment.get("requirements", [])

            # 存入 BUS
            root_task_id = self.config.parent_id or "ROOT"
            await self.bus.post_task(f"{self.node_id}:tasks", {
                "value": self._tasks, "type": "task_list", "parent_task": root_task_id
            })
            for i, task_item in enumerate(self._tasks):
                await self.bus.post_task(f"{self.node_id}:task_{task_item.get('task_id', i)}", {
                    "value": task_item, "type": "task", "parent_task": f"{self.node_id}:tasks"
                })
            await self.bus.post_task(f"{self.node_id}:requirements", {
                "value": self._requirements, "type": "requirements", "parent_task": "GLOBAL"
            })

            self._emit(ProgressEvent.INTENT_ANALYSIS,
                       f"综合评估完成: {len(self._tasks)} 个任务, {len(self._requirements)} 个约束, 类型: {assessment.get('complexity')}")

            # ── BATCH 分组注入 ──
            if self.config.depth == 0:
                import re as _re
                _batch_pattern = _re.compile(
                    r'(\d+)\s*[个张篇道条项份题]|'
                    r'[找收搜查获集生列翻译写]\D{0,4}(\d{2,})',
                    _re.UNICODE
                )
                _pre_tasks_to_inject = []
                
                # 若整体评估为 BATCH，将其参数应用至匹配 pattern 的 task
                global_complexity = assessment.get("complexity", "ATOMIC").upper()
                total = assessment.get("total_items", 0)
                est_per_item = assessment.get("estimated_output_per_item", 500)
                llm_suggested = assessment.get("suggested_batch_size", total)

                for t in list(self._tasks):
                    if t.get("_injected_pre_step"):
                        continue
                    desc = t.get("description", "")
                    m = _batch_pattern.search(desc)
                    if m or global_complexity == "BATCH":
                        t_complexity = global_complexity if m or len(self._tasks) == 1 else "ATOMIC"
                        if t_complexity == "BATCH":
                            try:
                                _model_spec = self._reasoning._llm._router._registry.get(
                                    self._reasoning._llm._router.default_model
                                ) if hasattr(self._reasoning._llm, '_router') else None
                                if _model_spec and est_per_item > 0:
                                    # 模型能力上限: 单次输出的 80% / 每条目估算
                                    model_limit = int(_model_spec.max_output_tokens * 0.8 / est_per_item)
                                    model_limit = max(model_limit, 1)
                                    batch_sz = min(llm_suggested, model_limit)
                                    self._emit(ProgressEvent.COMPLEXITY_DECISION,
                                               f"模型能力: {_model_spec.model_id} "
                                               f"max_out={_model_spec.max_output_tokens} "
                                               f"est/item={est_per_item} → batch_sz={batch_sz}")
                                else:
                                    batch_sz = llm_suggested
                            except Exception:
                                batch_sz = llm_suggested
                            if total > 0 and batch_sz > 0 and total > batch_sz:
                                # 大批量: 自动分组 + ★ 注入前置总列表任务
                                bi = t.get("bus_index", "batch")
                                n_chunks = (total + batch_sz - 1) // batch_sz
                                pre_step_bus = f"{bi}_master_list"

                                # ★ 核心: 注入前置任务到 self._tasks
                                # 这个任务会先生成总列表，后续 chunk 从列表中取
                                pre_task = {
                                    "task_id": f"{t['task_id']}_pre",
                                    "description": (
                                        f"为后续分批处理生成一份完整的{total}项总列表。"
                                        f"要求: 仅列出每项的编号、标题和简要说明(一句话)，"
                                        f"不需要详细内容。确保{total}项各不相同且覆盖所需范围"
                                        f"(如有难度要求，需由易到难排列)。"
                                        f"原始任务描述: {desc}"
                                    ),
                                    "bus_index": pre_step_bus,
                                    "_injected_pre_step": True,
                                }
                                # ★ 收集待注入的前置任务（延迟到循环结束后插入）
                                _pre_tasks_to_inject.append((t, pre_task))

                                # 生成 chunk 描述: 每个 chunk 引用前置任务的总列表
                                chunks = []
                                for start in range(0, total, batch_sz):
                                    end = min(start + batch_sz, total)
                                    chunk_idx = start // batch_sz
                                    chunks.append({
                                        "description": (
                                            f"从前置步骤的总列表(bus_index: {pre_step_bus})中，"
                                            f"取出第{start+1}-{end}项，"
                                            f"对每一项进行详细处理并生成完整内容。"
                                        ),
                                        "bus_index": f"{bi}_chunk_{chunk_idx}",
                                        "item_range": f"{start+1}-{end}",
                                        "chunk_index": chunk_idx,
                                        "total_chunks": n_chunks,
                                        "references_pre_step": pre_step_bus,
                                    })
                                batch_mode = "delegation" if self.config.enable_branching else "local"
                                t["_batch_pre_step"] = {
                                    "bus_index": pre_step_bus,
                                    "task_id": pre_task["task_id"],
                                }
                                t["_batch_chunks"] = chunks
                                t["_batch_mode"] = batch_mode
                                mode_label = "分支(DELEGATION)" if batch_mode == "delegation" else "串行(LOCAL)"
                                self._emit(ProgressEvent.COMPLEXITY_DECISION,
                                           f"BATCH 大批量(N={total}) → {mode_label} "
                                           f"注入前置任务({pre_task['task_id']}) "
                                           f"+ 分{len(chunks)}组×{batch_sz}项")
                            else:
                                self._emit(ProgressEvent.COMPLEXITY_DECISION,
                                           f"BATCH 小批量(N={total}) → 单步执行")
                # ★ 循环结束后，批量插入前置任务到 self._tasks
                for target_task, pre_task in reversed(_pre_tasks_to_inject):
                    idx = self._tasks.index(target_task)
                    self._tasks.insert(idx, pre_task)
            else:
                self._emit(ProgressEvent.COMPLEXITY_DECISION,
                           f"Phase 3 跳过: 子分支(depth={self.config.depth})")
            self._emit(ProgressEvent.COMPLEXITY_DECISION, "Phase 3 完成")

            # ★ 收集 batch 分析结果，供后续计划验证使用
            _batch_analysis_lines = []
            for t in self._tasks:
                if t.get("_batch_chunks"):
                    chunks = t["_batch_chunks"]
                    _batch_analysis_lines.append(
                        f"  - {t.get('task_id','?')}: 需分批处理, "
                        f"共{chunks[0].get('total_chunks', '?')}组, "
                        f"模式={t.get('_batch_mode','local')}, "
                        f"前置步骤='{t.get('_batch_pre_step',{}).get('task_id','?')}'"
                    )
            _batch_analysis_summary = (
                "【Phase3 原子性/分批分析结果】:\n" + "\n".join(_batch_analysis_lines)
            ) if _batch_analysis_lines else ""


            # ── Phase 4 & 5: Plan & Review (ReAct Loop) ──
            await self._set_state(NodeState.PLANNING)
            tools_desc = self._skills.describe_for_prompt()

            # ★ 从匹配的 Skill 模板中提取规划策略
            skill_planning_ctx = ""
            matched_template = self._resolve_skill_template()
            if matched_template:
                skill_planning_ctx = matched_template.get_planning_context()
                if skill_planning_ctx:
                    self._emit(ProgressEvent.COMPLEXITY_DECISION,
                               f"加载领域策略: {matched_template.name}")

            # ★ 首次规划: 只给节点树上下文，不给全量 bus 数据
            node_tree_ctx = self.bus.build_node_tree_context(self.node_id)

            # ★ ReAct 研究阶段: 让规划器主动检索信息 (读取 Skill 参考、查询总线)
            # ★ 构建技能目录: 包含文件路径，供研究阶段用 file_reader 深入了解
            skills_catalog_lines = []
            for tmpl in self._skills.list_templates():
                line = f"  - {tmpl.skill_id}: {tmpl.description[:100]}"
                if tmpl.source_path:
                    line += f"\n    SKILL文件: {tmpl.source_path}"
                if tmpl.reference_files:
                    for ref in tmpl.reference_files[:3]:
                        line += f"\n    参考文档: {ref}"
                skills_catalog_lines.append(line)
            skills_catalog = "\n".join(skills_catalog_lines) if skills_catalog_lines else ""

            research_ctx = ""
            try:
                research_ctx = await self._reasoning.plan_research(
                    self._tasks, self._requirements,
                    skill_planning_context=skill_planning_ctx,
                    bus=self.bus,
                    skills_catalog=skills_catalog,
                )
                if research_ctx:
                    self._emit(ProgressEvent.DEBUG_INFO,
                               f"[计划研究] 收集到 {len(research_ctx)} 字上下文")
            except Exception as e:
                self._logger.warning(f"plan_research 失败 (跳过): {e}")

            plan = await self._reasoning.generate_plan(
                self._tasks, self._requirements, tools_desc,
                bus_inventory=node_tree_ctx,
                skill_planning_context=skill_planning_ctx,
                enable_branching=self.config.enable_branching,
                research_context=research_ctx,
            )
            self._plan = plan

            for attempt in range(5):
                errors = self._reasoning.review_plan(plan)
                sem_issues = await self._reasoning.review_plan_semantic(
                    plan,
                    node_tree_context=node_tree_ctx,
                    bus_metadata=self.bus.build_metadata_only_summary(max_entries=15),
                    batch_analysis=_batch_analysis_summary,
                    research_context=research_ctx,
                )
                
                all_issues = errors + sem_issues
                if not all_issues:
                    break

                # ★ 如果语义审查因 LLM 调用失败而返回错误标记，跳过重规划（避免无限重试）
                if any("语义审查失败" in str(i) for i in sem_issues):
                    self._logger.warning(f"语义审查 LLM 调用失败，跳过重规划，使用当前计划继续执行")
                    break

                self._logger.warning(f"Plan review issues: {all_issues}")
                self._emit(ProgressEvent.REACT_REPLAN,
                           f"计划审查发现 {len(all_issues)} 个问题, 尝试重新生成计划 (Round {attempt+1})...")
                
                feedback_text = "\n".join(f"- {issue}" for issue in all_issues)

                # ★ 序列化当前计划 JSON，让 generate_plan 知道哪个步骤有问题
                prev_plan_json = json.dumps([
                    {
                        "step_id": a.step_id, "name": a.name,
                        "scope": a.scope.value, "description": a.description,
                        "bus_index": a.params.get("bus_index", ""),
                        "output_format": a.params.get("output_format", ""),
                        "references": a.params.get("references", []),
                        "applicable_requirements": a.params.get("applicable_requirements", []),
                        "preconditions": a.preconditions,
                    }
                    for a in plan.actions
                ], ensure_ascii=False, indent=2)

                # ★ 重规划时也只给节点树上下文，不注入全量 bus 数据
                # 如果 LLM 需要查询 bus 数据，可通过 bus_query 工具主动查询
                plan = await self._reasoning.generate_plan(
                    self._tasks, self._requirements, tools_desc,
                    feedback=feedback_text,
                    previous_plan=prev_plan_json,
                    bus_inventory=node_tree_ctx,
                    skill_planning_context=skill_planning_ctx,
                    enable_branching=self.config.enable_branching,
                    research_context=research_ctx,
                )
                self._plan = plan
                
            if all_issues:
                self._logger.warning(f"Replan still has {len(all_issues)} issues, proceeding anyway.")

            # 报告计划
            plan_desc = self._format_plan(plan)
            self._emit(ProgressEvent.PLAN_VALIDATED, plan_desc)
            await self._ctx_branch.write(
                ContextCategory.PDDL_PLAN,
                {"plan_id": plan.plan_id, "actions": [a.describe() for a in plan.actions]},
                is_high_value=True,
            )

            # ── Phase 6: Execute (逐步: Rewrite → Execute → Upload) ──
            await self._set_state(NodeState.EXECUTING)
            step_issues: List[str] = []

            # 运行时依赖追踪：记录已派发但尚未同步的 DELEGATION
            # {action_name: {"bus_index": str, "child_id": str}}
            _dispatched_delegations: Dict[str, Dict[str, str]] = {}
            _skipped_steps: Set[str] = set()  # 依赖失败而跳过的步骤

            for action in plan.actions:
                if self._cancellation_event.is_set():
                    return {"status": "KILLED", "node_id": self.node_id}

                # ★ 跳过因前置失败而标记的步骤
                if action.name in _skipped_steps:
                    continue

                # ★ 运行时依赖屏障 ★
                # 如果当前步骤引用了某个尚未被 COORDINATION 收集的 DELEGATION 的产出，
                # 则自动在此处等待对应分支完成（即使 Plan 没有显式安排 COORDINATION）
                if action.scope != ActionScope.COORDINATION and self._active_children:
                    refs = action.params.get("references", [])
                    unresolved_deps = []
                    for ref in refs:
                        for deleg_name, deleg_info in _dispatched_delegations.items():
                            if deleg_info["bus_index"] == ref and deleg_name in self._active_children:
                                unresolved_deps.append(deleg_name)
                    if unresolved_deps:
                        self._emit(ProgressEvent.BRANCH_WAITING,
                                   f"[依赖屏障] 步骤 {action.name} 依赖未完成的分支 "
                                   f"{unresolved_deps}，自动等待...")
                        for dep_name in unresolved_deps:
                            if dep_name in self._active_children:
                                dep_task = self._active_children[dep_name]
                                try:
                                    dep_result = await asyncio.wait_for(dep_task, timeout=600)
                                    dep_result = dep_result if isinstance(dep_result, dict) else {"output": str(dep_result)}
                                    self._child_results[dep_name] = dep_result
                                    self._execution_state[dep_name] = dep_result
                                    # ★ 将分支产出写入父节点的 bus 位置
                                    dep_info = _dispatched_delegations.get(dep_name, {})
                                    dep_bus = dep_info.get("bus_index", "") if isinstance(dep_info, dict) else dep_info
                                    dep_child_id = dep_info.get("child_id", "") if isinstance(dep_info, dict) else ""
                                    if dep_bus:
                                        # ★ 精确寻址: 使用 child_id 前缀查询 bus
                                        dep_content = ""
                                        if dep_child_id:
                                            bus_entries = self.bus.query_tasks(f"{dep_child_id}:")
                                        else:
                                            bus_entries = self.bus.query_tasks(f"branch_")
                                        for bus_key, bus_val in bus_entries.items():
                                            val = bus_val.get("value", "")
                                            if isinstance(val, str) and len(val.strip()) > len(dep_content):
                                                dep_content = val
                                        # 策略2: 降级到 _extract_content
                                        if not dep_content:
                                            dep_content = self._reasoning._extract_content(dep_name, dep_result)
                                        if dep_content:
                                            await self.bus.post_task(f"{self.node_id}:{dep_bus}", {
                                                "value": dep_content,
                                                "type": "delegation_output",
                                                "step": dep_name,
                                                "node_id": self.node_id,
                                            })
                                            self._emit(ProgressEvent.DEBUG_INFO,
                                                       f"[依赖屏障] 分支 {dep_name} 产出已写入 "
                                                       f"{self.node_id}:{dep_bus} ({len(dep_content)}字)")
                                except asyncio.TimeoutError:
                                    self._emit(ProgressEvent.ERROR,
                                               f"分支 {dep_name} 等待超时")
                                except Exception as e:
                                    self._logger.warning(f"依赖屏障等待失败 {dep_name}: {e}")
                                finally:
                                    self._active_children.pop(dep_name, None)
                        _dispatched_delegations = {
                            k: v for k, v in _dispatched_delegations.items()
                            if k in self._active_children
                        }

                desc = action.description[:50] if action.description else action.name
                self._emit(ProgressEvent.STEP_EXECUTING,
                           f"[{action.step_id}/{len(plan.actions)}] "
                           f"{action.scope.value}: {desc}")

                result = await self._execute_action(action)

                # 追踪 DELEGATION 的派发
                if action.scope == ActionScope.DELEGATION:
                    deleg_bus = action.params.get("bus_index", action.name)
                    # ★ 记录精确的 child_id 和 bus_index
                    child_id = result.get("child_id", "") if isinstance(result, dict) else ""
                    _dispatched_delegations[action.name] = {
                        "bus_index": deleg_bus,
                        "child_id": child_id,
                    }
                self._execution_state[action.name] = result

                # ── 步骤检查 + 质量评估 (模型判断, 非硬编码规则) ──
                check = self._reasoning.check_step_result(action, result)

                # ★ LLM 质量检查: 对 LOCAL 步骤的有效输出进行深度检验
                # 由模型决定步骤是否成功, 包括工具操作型步骤 (file_writer, MCP 工具等)
                if (check["ok"] and check.get("has_data") and
                        action.scope == ActionScope.LOCAL):
                    quality = await self._reasoning.check_step_quality(action, result)
                    if quality["severity"] == "major":
                        check = {
                            "ok": False, "has_data": True, "is_partial": True,
                            "issue": f"质量不达标: {quality['feedback'][:150]}",
                        }
                        self._emit(ProgressEvent.DEBUG_INFO,
                                   f"[质量检查] {action.name}: MAJOR — {quality['feedback'][:80]}")
                    elif quality["severity"] == "minor":
                        self._emit(ProgressEvent.DEBUG_INFO,
                                   f"[质量检查] {action.name}: minor — {quality['feedback'][:80]}")

                # ── Upload: 在质量检查之后发布到 bus ──
                # ★ DELEGATION 步骤跳过 (返回 DISPATCHED, 无内容)
                bus_index = action.params.get("bus_index", "")
                if bus_index and action.scope != ActionScope.DELEGATION:
                    content = self._reasoning._extract_content(action.name, result)
                    if check["ok"]:
                        # 质量检查通过 → 上传为 SUCCESS
                        upload_value = content or "步骤执行成功"
                        await self.bus.post_task(f"{self.node_id}:{bus_index}", {
                            "value": upload_value,
                            "type": f"{action.scope.value.lower()}_output",
                            "status": "SUCCESS",
                            "step": action.name,
                            "node_id": self.node_id,
                        })
                        self._emit(ProgressEvent.DEBUG_INFO,
                                   f"Upload [{bus_index}]: {len(upload_value)}字")
                    else:
                        # 质量检查未通过 → 上传为 FAILED
                        err_msg = check.get("issue", "") or (result.get("error", "") if isinstance(result, dict) else "") or "未通过质量检查"
                        await self.bus.post_task(f"{self.node_id}:{bus_index}", {
                            "value": "",
                            "type": f"{action.scope.value.lower()}_output",
                            "status": "FAILED",
                            "error": err_msg[:200],
                            "step": action.name,
                            "node_id": self.node_id,
                        })

                if not check["ok"]:
                    self._emit(ProgressEvent.REACT_STEP_FAILED,
                               f"步骤 [{action.name}] 问题: {check['issue'][:50]}")
                    step_issues.append(f"{action.name}: {check['issue']}")

                    # ★ 检查后续步骤是否依赖此失败步骤
                    failed_bus_index = action.params.get("bus_index", action.name)
                    has_dependents = False
                    for future_action in plan.actions[action.step_id:]:
                        future_refs = future_action.params.get("references", [])
                        future_preconds = [pc.replace("_done", "").strip()
                                           for pc in future_action.preconditions]
                        if (failed_bus_index in future_refs or
                                action.name in future_refs or
                                action.name in future_preconds):
                            has_dependents = True
                            break

                    if has_dependents:
                        # ★ 有后续步骤依赖此步骤 → 立即尝试 recovery
                        self._emit(ProgressEvent.REACT_RETRY,
                                   f"步骤 [{action.name}] 有后续依赖，立即 recovery")
                        recovery = await self._reasoning.plan_recovery(
                            [action.name],
                            [f"{action.name}: {check['issue']}"],
                            self._execution_state,
                            plan=self._plan,
                            bus=self.bus,
                        )
                        recovery_ok = False
                        if recovery:
                            for ra in recovery:
                                r = await self._execute_action(ra)
                                rc = self._reasoning._extract_content(ra.name, r)
                                # ★ 用 check_step_result 判断恢复是否成功 (模型驱动, 非硬编码)
                                recovery_check = self._reasoning.check_step_result(ra, r)
                                if recovery_check["ok"]:
                                    # recovery 成功: 覆盖原始步骤
                                    original_name = ra.name
                                    if original_name.startswith("recovery_"):
                                        original_name = original_name[len("recovery_"):]
                                    self._execution_state[original_name] = r
                                    # 更新 bus
                                    bi = ra.params.get("bus_index", bus_index)
                                    if bi:
                                        await self.bus.post_task(f"{self.node_id}:{bi}", {
                                            "value": rc,
                                            "type": "recovery_output",
                                            "status": "SUCCESS",
                                            "step": original_name,
                                            "node_id": self.node_id,
                                        })
                                    recovery_ok = True
                                    self._emit(ProgressEvent.STEP_COMPLETED,
                                               f"恢复 [{original_name}] 成功 ({len(rc)}字)")
                                    # 从 step_issues 中移除已恢复的
                                    step_issues = [si for si in step_issues
                                                   if not si.startswith(f"{original_name}:")]

                        if not recovery_ok:
                            # recovery 失败 → 跳过所有依赖此步骤的后续步骤
                            skipped_names = set()
                            failed_outputs = {failed_bus_index, action.name}
                            for future_action in plan.actions[action.step_id:]:
                                fr = future_action.params.get("references", [])
                                fp = [pc.replace("_done", "").strip()
                                      for pc in future_action.preconditions]
                                if (failed_outputs & set(fr)) or (failed_outputs & set(fp)):
                                    skipped_names.add(future_action.name)
                                    # 被跳过的步骤的产出也加入失败集合，传播跳过
                                    fb = future_action.params.get("bus_index", future_action.name)
                                    failed_outputs.add(fb)
                                    failed_outputs.add(future_action.name)
                            if skipped_names:
                                self._emit(ProgressEvent.DEBUG_INFO,
                                           f"跳过依赖失败步骤的后续: {skipped_names}")
                                for sn in skipped_names:
                                    self._execution_state[sn] = {
                                        "status": "SKIPPED",
                                        "error": f"前置步骤 {action.name} 失败且恢复未成功",
                                    }
                                    step_issues.append(f"{sn}: SKIPPED (依赖 {action.name})")
                                # ★ 记入跳过集合，后续循环会检查并跳过
                                _skipped_steps.update(skipped_names)

                elif check.get("is_partial"):
                    self._emit(ProgressEvent.STEP_COMPLETED,
                               f"[{action.step_id}] {action.name} ~ 部分完成")
                else:
                    self._emit(ProgressEvent.STEP_COMPLETED,
                               f"[{action.step_id}] {desc} ✓")

                await self._ctx_branch.write_action_log(
                    action.step_id, action.name, result
                )

            # ── Phase 6.5: ReAct 评估 ──
            evaluation = await self._reasoning.evaluate_execution(self._execution_state)
            quality = evaluation["quality"]

            if quality != "GOOD":
                self._emit(ProgressEvent.REACT_EVALUATING,
                           f"质量: {quality}, 失败: {evaluation['failed_steps']}")

                for react_round in range(max_react_rounds):
                    if quality == "GOOD":
                        break
                    recovery = await self._reasoning.plan_recovery(
                        evaluation["failed_steps"], evaluation["issues"],
                        self._execution_state,
                        plan=self._plan,
                        bus=self.bus,
                    )
                    if not recovery:
                        break
                    self._emit(ProgressEvent.REACT_RETRY,
                               f"恢复 {len(recovery)} 步 (轮次 {react_round+1})")

                    # ★ 按依赖顺序排序恢复步骤:
                    # 核心步骤(无 references 或 references 已在 bus 中的) 先执行
                    # 依赖核心步骤的步骤后执行
                    def _get_recovery_order(actions):
                        """按依赖拓扑排序恢复步骤"""
                        ordered = []
                        remaining = list(actions)
                        resolved = set()
                        # 收集所有已成功的 bus_index
                        for sn, sr in self._execution_state.items():
                            if isinstance(sr, dict) and sr.get("status") not in ("FAILURE", "SKIPPED", "FAILED"):
                                resolved.add(sn)
                        max_passes = len(remaining) + 1
                        for _ in range(max_passes):
                            if not remaining:
                                break
                            progressed = False
                            next_remaining = []
                            for ra in remaining:
                                refs = ra.params.get("references", [])
                                preconds = [pc.replace("_done", "").strip() for pc in ra.preconditions]
                                # 检查此步骤的所有依赖是否已 resolved
                                deps_met = all(
                                    ref in resolved for ref in refs
                                ) and all(
                                    pc in resolved for pc in preconds
                                )
                                if deps_met:
                                    ordered.append(ra)
                                    original_name = ra.name
                                    if original_name.startswith("recovery_"):
                                        original_name = original_name[len("recovery_"):]
                                    bi = ra.params.get("bus_index", original_name)
                                    resolved.add(original_name)
                                    resolved.add(bi)
                                    resolved.add(ra.name)
                                    progressed = True
                                else:
                                    next_remaining.append(ra)
                            remaining = next_remaining
                            if not progressed:
                                break
                        # 未能排序的步骤追加到末尾 (它们的依赖可能本轮无法满足)
                        ordered.extend(remaining)
                        return ordered

                    sorted_recovery = _get_recovery_order(recovery)

                    # ★ 按排序后顺序执行恢复步骤
                    recovered_this_round = set()  # 本轮成功恢复的原始步骤名
                    for ra in sorted_recovery:
                        # ★ 检查此恢复步骤的依赖是否已恢复
                        refs = ra.params.get("references", [])
                        original_name = ra.name
                        if original_name.startswith("recovery_"):
                            original_name = original_name[len("recovery_"):]

                        # 检查依赖的步骤是否都有有效数据
                        deps_ok = True
                        for ref in refs:
                            ref_state = self._execution_state.get(ref, {})
                            if isinstance(ref_state, dict) and ref_state.get("status") in ("FAILURE", "SKIPPED", "FAILED"):
                                # 如果依赖步骤也在本轮成功恢复过，则可以继续
                                if ref not in recovered_this_round:
                                    deps_ok = False
                                    self._emit(ProgressEvent.DEBUG_INFO,
                                               f"跳过 [{ra.name}]: 依赖 [{ref}] 仍未恢复")
                                    break

                        if not deps_ok:
                            continue

                        r = await self._execute_action(ra)
                        self._execution_state[ra.name] = r

                        # 检查恢复是否产出了有效内容
                        rc = self._reasoning._extract_content(ra.name, r)
                        # ★ 用 check_step_result 判断恢复是否成功 (模型驱动, 非硬编码)
                        recovery_check = self._reasoning.check_step_result(ra, r)
                        if recovery_check["ok"]:
                            # 恢复成功: 用恢复结果覆盖原始步骤的失败记录
                            self._execution_state[original_name] = r
                            recovered_this_round.add(original_name)
                            self._emit(ProgressEvent.STEP_COMPLETED,
                                       f"恢复 [{original_name}] 成功 ({len(rc) if rc else 0}字)")

                        bi = ra.params.get("bus_index", "")
                        if bi and recovery_check["ok"]:
                            await self.bus.post_task(f"{self.node_id}:{bi}", {
                                "value": (rc or "步骤执行成功")[:8000],
                                "type": "recovery_output",
                                "status": "SUCCESS",
                                "step": original_name,
                                "node_id": self.node_id,
                            })

                    # ★ 关键: 如果本轮有依赖被恢复，检查是否有已完成但依赖旧数据的步骤需要重跑
                    if recovered_this_round:
                        steps_needing_rerun = set()
                        for act in plan.actions:
                            act_refs = act.params.get("references", [])
                            act_preconds = [pc.replace("_done", "").strip() for pc in act.preconditions]
                            # 如果此步骤依赖了本轮刚恢复的步骤，且此步骤之前已经执行过(但可能用了旧数据)
                            if (set(act_refs) & recovered_this_round) or (set(act_preconds) & recovered_this_round):
                                state = self._execution_state.get(act.name, {})
                                if isinstance(state, dict) and state.get("status") == "SUCCESS":
                                    steps_needing_rerun.add(act.name)
                        if steps_needing_rerun:
                            self._emit(ProgressEvent.DEBUG_INFO,
                                       f"依赖已恢复，需要重跑: {steps_needing_rerun}")
                            for act in plan.actions:
                                if act.name in steps_needing_rerun:
                                    self._emit(ProgressEvent.REACT_RETRY,
                                               f"重跑 [{act.name}] (依赖数据已更新)")
                                    r = await self._execute_action(act)
                                    self._execution_state[act.name] = r
                                    rc = self._reasoning._extract_content(act.name, r)
                                    bi = act.params.get("bus_index", "")
                                    if bi and rc and len(rc.strip()) >= 10:
                                        await self.bus.post_task(f"{self.node_id}:{bi}", {
                                            "value": rc[:8000],
                                            "type": "rerun_output",
                                            "status": "SUCCESS",
                                            "step": act.name,
                                            "node_id": self.node_id,
                                        })

                    evaluation = await self._reasoning.evaluate_execution(
                        self._execution_state
                    )
                    quality = evaluation["quality"]

            # ── Phase 7: 最终综合 + Upload ──
            final_result = await self._reasoning.synthesize_result(self._execution_state)

            # 最终输出上传到 bus
            output = final_result.get("output", "")
            if output:
                await self.bus.post_task(f"{self.node_id}:_output", {
                    "value": output[:8000], "type": "final_output",
                })

            # JSON 解析: 如果输出是 JSON dict, 自动拆为 keyed 条目
            try:
                clean = output.strip()
                if clean.startswith("{") and clean.endswith("}"):
                    parsed = json.loads(clean)
                    if isinstance(parsed, dict) and len(parsed) >= 2:
                        for k, v in parsed.items():
                            await self.bus.post_task(f"{self.node_id}:{k}", {
                                "value": str(v), "type": "json_parsed",
                            })
                        self._emit(ProgressEvent.DEBUG_INFO,
                                   f"JSON 解析: {len(parsed)} 个条目")
            except (json.JSONDecodeError, Exception):
                pass

            # Manifest + Execution Report
            step_report = []
            for action in plan.actions:
                result = self._execution_state.get(action.name)
                content = self._reasoning._extract_content(action.name, result) if result else ""
                bus_idx = action.params.get("bus_index", "")
                step_status = "SUCCESS" if content and len(content.strip()) >= 50 else "FAILED"
                err = ""
                if step_status == "FAILED" and isinstance(result, dict):
                    err = result.get("error", "无有效输出")[:150]
                step_report.append({
                    "step_id": action.step_id,
                    "name": action.name,
                    "bus_index": bus_idx,
                    "status": step_status,
                    "error": err,
                    "description": action.description[:100],
                })

            # 上传结构化执行报告到 bus
            await self.bus.post_task(f"{self.node_id}:_execution_report", {
                "value": json.dumps(step_report, ensure_ascii=False),
                "type": "execution_report",
                "node_id": self.node_id,
                "total_steps": len(plan.actions),
                "succeeded": sum(1 for s in step_report if s["status"] == "SUCCESS"),
                "failed": sum(1 for s in step_report if s["status"] == "FAILED"),
            })

            all_keys = [
                k for k in self.bus.list_task_keys(f"{self.node_id}:")
                if not k.endswith(":_manifest") and not k.endswith(":tasks")
                and not k.endswith(":requirements")
                and not k.endswith(":_execution_report")
            ]
            if all_keys:
                manifest = {"producer": self.node_id, "count": len(all_keys), "keys": all_keys}
                await self.bus.post_task(f"{self.node_id}:_manifest", manifest)
                final_result["_manifest"] = manifest
                self._emit(ProgressEvent.DEBUG_INFO,
                           f"Manifest: {len(all_keys)} 条目")

            # 状态判定
            status = final_result.get("status", "SUCCESS")
            # 纯 LOCAL ATOMIC 且 synthesize 判 SUCCESS 且有实质输出 → 信任
            is_local_only = not plan.delegation_actions and not plan.coordination_actions
            if is_local_only and status == "SUCCESS" and len(output) > 100:
                final_result["status"] = "SUCCESS"
            # PARTIAL 也算成功
            await self._set_state(
                NodeState.SUCCEEDED if status in ("SUCCESS", "PARTIAL")
                else NodeState.FAILED
            )
            self._emit(ProgressEvent.NODE_FINISHED,
                       f"节点 [{self.node_id}] {final_result['status']}")

            await self._report_result(final_result)
            return final_result

        except Exception as e:
            self._logger.error(f"Node failed: {e}", exc_info=True)
            self._emit(ProgressEvent.ERROR, f"节点 [{self.node_id}] 失败: {str(e)[:60]}")
            await self._set_state(NodeState.FAILED)
            await self._report_failure(str(e))
            return {"status": "FAILURE", "error": str(e), "node_id": self.node_id}

        finally:
            await self._cleanup()

    # =====================================================================
    # 步骤执行分派
    # =====================================================================

    async def _execute_action(self, action: PDDLAction) -> Any:
        """根据 scope 分派执行"""
        if action.scope == ActionScope.DELEGATION:
            return await self._handle_delegation(action)
        elif action.scope == ActionScope.LOCAL:
            return await self._handle_local(action)
        elif action.scope == ActionScope.COORDINATION:
            return await self._handle_coordination(action)
        else:
            raise ValueError(f"Unknown scope: {action.scope}")

    # =====================================================================
    # LOCAL 执行 (Skill 匹配 → 工具实例化 → Rewrite → Execute)
    # =====================================================================

    async def _handle_local(self, action: PDDLAction) -> Dict[str, Any]:
        """
        LOCAL 步骤: 结合 Skill 驱动的 ReAct 机制执行。

        流程:
        1. 匹配最合适的 Skill 模板
        2. 如有匹配: 实例化 Skill 声明的工具, agent_node 退化为纯执行者
        3. ReAct 循环: Rewrite(注入Skill) → LLM推理 → 解析工具调用 → 执行工具 → 回传结果
        4. 循环结束后清理工具实例, 恢复管理者状态
        """
        bus_data = self._collect_bus_data(action)
        max_react_rounds = 7  # Skill 模式下允许更多轮次 (有工具交互)
        last_execute_and_answer = "[]"
        output = ""
        result = {}
        tool_results: List[Dict[str, Any]] = []  # 收集工具调用记录

        # ── Phase A: Skill 匹配 ──
        templates_desc = self._skills.describe_templates_for_prompt()
        matched_skill_id = await self._reasoning.match_skill(action, templates_desc)
        matched_skill = None
        tool_instances: Dict[str, Any] = {}  # tool_id → BaseTool instance

        if matched_skill_id:
            matched_skill = self._skills.get_template(matched_skill_id)
            if matched_skill:
                self._emit(ProgressEvent.DEBUG_INFO,
                           f"匹配 Skill: {matched_skill.name} ({matched_skill_id})")

                # ── Phase B: 实例化 Skill 声明的工具 ──
                for tool_id in matched_skill.tools:
                    try:
                        tool = await self._tool_factory.create(tool_id)
                        if tool:
                            tool_instances[tool_id] = tool
                    except Exception as e:
                        self._logger.warning(f"工具 {tool_id} 实例化失败: {e}")

                if tool_instances:
                    self._emit(ProgressEvent.DEBUG_INFO,
                               f"已加载工具: {list(tool_instances.keys())}")

                # Skill 模式: 允许更多 ReAct 轮次
                max_react_rounds = 7
            else:
                self._logger.warning(f"Skill {matched_skill_id} 模板未找到，降级为纯文本模式")
        else:
            # 非 Skill 模式: 保持 3 轮
            max_react_rounds = 7

        # ★ 系统级工具: bus_query 始终可用 (无论匹配了什么 Skill)
        try:
            from mas.tools.local.bus_query import BusQueryTool
            bus_query_tool = BusQueryTool(bus=self.bus)
            await bus_query_tool.initialize()
            tool_instances["bus_query"] = bus_query_tool
        except Exception as e:
            self._logger.warning(f"系统工具 bus_query 加载失败: {e}")

        # ★ 系统级工具: human_ask 始终可用 (请求人类协助)
        # 使用 runtime 共享的实例 (挂载在 bus._shared_human_ask 上)
        try:
            shared_human_ask = getattr(self.bus, '_shared_human_ask', None)
            if shared_human_ask is not None:
                tool_instances["human_ask"] = shared_human_ask
            else:
                from mas.tools.local.human_ask import HumanAskTool
                human_ask_tool = HumanAskTool(bus=self.bus)
                await human_ask_tool.initialize()
                tool_instances["human_ask"] = human_ask_tool
        except Exception as e:
            self._logger.warning(f"系统工具 human_ask 加载失败: {e}")

        # ★ 系统级工具: 信息获取工具始终可用 (不论 Skill 是否声明)
        _system_tools = [
            ("file_reader", "mas.tools.local.file_io", "FileReader"),
            ("file_writer", "mas.tools.local.file_io", "FileWriter"),
            ("web_search", "mas.tools.local.web_search", "WebSearchTool"),
            ("web_fetch", "mas.tools.local.web_fetch", "WebFetchTool"),
            ("agent_comm", "mas.tools.local.agent_comm", "AgentCommTool"),
        ]
        for tool_id, module_path, class_name in _system_tools:
            if tool_id not in tool_instances:
                try:
                    import importlib
                    mod = importlib.import_module(module_path)
                    cls = getattr(mod, class_name)
                    tool = cls()
                    await tool.initialize()
                    tool_instances[tool_id] = tool
                except Exception as e:
                    self._logger.warning(f"系统工具 {tool_id} 加载失败: {e}")

        # ★ 注入 bus 到 file_writer (如果已加载)，支持 bus_refs 直写功能
        if "file_writer" in tool_instances and hasattr(tool_instances["file_writer"], "_bus"):
            tool_instances["file_writer"]._bus = self.bus

        # ★ MCP 工具注入 (全局 + Skill 专用)
        _mcp_desc_lines: List[str] = []  # 收集 MCP 工具描述，供 prompt 注入
        try:
            from mas.tools.local.mcp_wrapper import MCPToolWrapper

            # 全局 MCP 工具 (runtime 挂载到 bus 上)
            global_mcp = getattr(self.bus, '_shared_mcp_client', None)
            if global_mcp and global_mcp.is_connected:
                for tool_name, schema in global_mcp._tool_schemas.items():
                    if tool_name not in tool_instances:
                        wrapper = MCPToolWrapper(global_mcp, tool_name, schema)
                        tool_instances[tool_name] = wrapper
                        _mcp_desc_lines.append(
                            f"  - {tool_name}: {schema.get('description', '')[:80]}"
                        )
                if _mcp_desc_lines:
                    self._emit(ProgressEvent.DEBUG_INFO,
                               f"全局 MCP 工具: {list(global_mcp.get_available_tools().keys())}")

            # Skill 专用 MCP 工具 (连接池: 缓存在 bus 上，同一 Skill 复用连接)
            if matched_skill and matched_skill.mcp_tools:
                skill_id = matched_skill.skill_id
                # 初始化缓存 dict
                if not hasattr(self.bus, '_skill_mcp_cache'):
                    self.bus._skill_mcp_cache = {}
                cache = self.bus._skill_mcp_cache

                if skill_id in cache and cache[skill_id].is_connected:
                    # 复用已有连接
                    skill_mcp = cache[skill_id]
                    self._emit(ProgressEvent.DEBUG_INFO,
                               f"Skill MCP 复用缓存连接: {skill_id}")
                else:
                    # 新建连接并缓存
                    from mas.tools.mcp_client import MCPToolClient
                    skill_mcp = MCPToolClient()
                    for mcp_def in matched_skill.mcp_tools:
                        if isinstance(mcp_def, dict) and mcp_def.get("server"):
                            tools_filter = mcp_def.get("tools") or None
                            if isinstance(tools_filter, list) and not tools_filter:
                                tools_filter = None
                            try:
                                await skill_mcp.connect(mcp_def["server"], tools_filter)
                            except Exception as e:
                                self._logger.warning(
                                    f"Skill MCP 连接失败 [{mcp_def.get('server')}]: {e}"
                                )
                    if skill_mcp.is_connected:
                        cache[skill_id] = skill_mcp  # 缓存

                if skill_mcp.is_connected:
                    for tool_name, schema in skill_mcp._tool_schemas.items():
                        if tool_name not in tool_instances:
                            wrapper = MCPToolWrapper(skill_mcp, tool_name, schema)
                            tool_instances[tool_name] = wrapper
                            _mcp_desc_lines.append(
                                f"  - {tool_name}: {schema.get('description', '')[:80]} [Skill]"
                            )
                    self._emit(ProgressEvent.DEBUG_INFO,
                               f"Skill MCP 工具: {list(skill_mcp.get_available_tools().keys())}")
        except Exception as e:
            self._logger.warning(f"MCP 工具注入失败: {e}")

        # ★ Native Tool Calling Schema 提取
        openai_tools = []
        for name, inst in tool_instances.items():
            if hasattr(inst, "get_schema"):
                t_schema = inst.get_schema()
                if "name" in t_schema and "parameters" in t_schema:
                    openai_tools.append({
                        "type": "function",
                        "function": t_schema
                    })

        _full_skills_desc = self._skills.describe_for_prompt()
        prompt = self._reasoning.rewrite_prompt(
            action=action,
            bus_data=bus_data,
            execution_state=self._execution_state,
            all_requirements=self._requirements,
            skills_desc=_full_skills_desc,
            last_execute_and_answer="无",
            matched_skill=matched_skill,
            round_summary="无",
        )

        # ─── 滑动窗口 CoT 执行循环 ───
        # 每一轮只构建 system + user 两条消息(窗口不堆叠)
        # system_prompt 完全静态(prompt cache 友好)
        # user 消息 = [Goal+Requirements+References] + [累积历史总结] + [上一步工具意图和结果]
        _static_system = prompt["system_prompt"]
        _static_user_base = prompt["user_prompt"]
        _running_summary = ""  # 累积的历史总结 (每轮由 LLM 输出文本滚动更新)
        _last_intent = ""
        _last_tool_result = ""

        tool_history = []  # 完整的工具调用记录 (结构化)
        effective_round = 0
        tool_results = []

        def _build_exec_user_msg(is_first: bool) -> str:
            # Part 1: 原始任务描述 (Goal/Reqs/Refs)
            parts = [_static_user_base]
            if is_first:
                return "\n\n".join(parts)
            # Part 2: 执行进展记忆 (LSTM核心 - 始终显示，即使为空)
            memory = _running_summary if _running_summary else "(尚无历史记录)"
            parts.append(f"[执行进展记忆]:\n{memory}")
            # Part 3: 上一步的工具调用和结果 (原始)
            parts.append(f"[上一步操作]: {_last_intent}")
            parts.append(f"[上一步结果]:\n{_last_tool_result[:2500]}")
            # Part 4: 融合指令
            parts.append(
                "现在请输出新的[执行进展记忆]（将替换上面的旧版本）。"
                "要求：保留旧记忆中仍然重要的信息，融入本轮新结果，"
                "形成一份完整的3-5句进展摘要。不要丢弃之前的关键发现。"
                "\n然后决定：继续调用工具 或 以 `[Output]:` 开头输出最终交付成果。"
            )
            return "\n\n".join(parts)

        try:
            result = None
            for round_idx in range(max_react_rounds + 10):
                if effective_round >= max_react_rounds:
                    break

                self._emit(ProgressEvent.LLM_CALLING,
                           f"LLM推理(Native Tool Calling): {action.description[:40]}... (Round {round_idx+1})")

                is_first = (round_idx == 0)
                user_msg = _build_exec_user_msg(is_first)

                # ★ 每轮构建全新的 2 条消息 (滑动窗口)
                messages = [
                    {"role": "system", "content": _static_system},
                    {"role": "user", "content": user_msg},
                ]

                try:
                    resp = await self._reasoning.execute_llm(
                        system_prompt="", user_prompt="",
                        messages=messages, tools=openai_tools
                    )
                except Exception as e:
                    return {"status": "FAILURE", "error": str(e)}

                output_text = resp.content or ""
                tool_calls = resp.tool_calls or []

                # ── 处理 LLM 文本输出: 作为压缩总结滚动更新 ──
                if output_text.strip():
                    # 先检查是否已经给出最终输出
                    import re as _re
                    _final_output_match = _re.search(r'\[Output\]\s*:?\s*\n?(.*)', output_text, _re.DOTALL | _re.IGNORECASE)

                    if _final_output_match and not tool_calls:
                        # ★ 纯文本输出且包含 [Output] → 最终结果阶段
                        _final_content = _final_output_match.group(1).strip()
                        cleaned_output = await self._reasoning.clean_executor_output(
                            _final_content, action.description or action.name, self.config.depth
                        )
                        result = {
                            "output": cleaned_output, "llm_output": output_text, "status": "SUCCESS",
                            "tool_results": tool_results if tool_results else None,
                        }

                        check = self._reasoning.check_step_result(action, result)
                        if check["ok"]:
                            self._emit(ProgressEvent.DEBUG_INFO,
                                       f"步骤 [{action.name}] 成功输出 ({len(output_text)}字)")
                            return result

                    # ★ LSTM式记忆融合: LLM的文本输出直接替换旧摘要(不叠加)
                    # LLM 每轮被要求输出「融合后的执行进展总结」，包含:
                    # 做了什么 → 出现了什么情况 → 为什么要执行下一步
                    # 因此其输出本身就是最新的完整摘要，直接替换即可
                    _running_summary = output_text[:800]

                if tool_calls:
                    any_error = False
                    # 一轮只处理一个工具保持 CoT 粒度
                    tc = tool_calls[0]
                    func = tc.get("function", {})
                    name = func.get("name", "")
                    args_str = func.get("arguments", "{}")
                    try:
                        import json
                        args_obj = json.loads(args_str)
                    except Exception:
                        args_obj = {}

                    _last_intent = f"调用 {name}({json.dumps(args_obj, ensure_ascii=False)[:200]})"

                    tool_result = await self._execute_tool_call({"tool": name, "params": args_obj}, tool_instances)

                    # ★ human_ask 超时/跳过处理: 停止执行循环，返回 NEEDS_HUMAN
                    # 避免 human_ask 超时后系统继续盲目重试其他失败的工具
                    if name == "human_ask" and isinstance(tool_result, dict):
                        hr_status = tool_result.get("status", "")
                        if hr_status == "timeout":
                            self._emit(ProgressEvent.DEBUG_INFO,
                                       f"human_ask 超时(5分钟无响应)，停止执行并上报 NEEDS_HUMAN")
                            return {
                                "status": "NEEDS_HUMAN",
                                "output": f"等待人类回答超时。问题: {args_obj.get('question', '')}\n"
                                          f"系统已暂停，请重新执行并在提示出现时输入回答。",
                                "tool_results": tool_results,
                            }
                        elif hr_status == "ok" and tool_result.get("response"):
                            # 人类给出了回答，更新 last_tool_result 并继续
                            self._emit(ProgressEvent.DEBUG_INFO,
                                       f"human_ask 已响应: {tool_result.get('response', '')[:80]}")

                    is_error = isinstance(tool_result, dict) and "error" in tool_result
                    if is_error:
                        any_error = True

                    tool_results.append({
                        "tool": name,
                        "params": args_obj,
                        "result": str(tool_result)[:2000],
                    })

                    _last_tool_result = str(tool_result)[:3000]

                    tool_history.append(
                        f"[Round {round_idx+1}] {name} {'❌失败' if is_error else '✓成功'}\n"
                        f"  参数: {args_str[:200]}\n"
                        f"  结果: {str(tool_result)[:500]}"
                    )

                    if not any_error:
                        effective_round += 1

                    # ★ 关键修复: 当 LLM 未输出文本(Content为空)时，自动构建进展摘要
                    # 很多 LLM 在返回 tool_calls 时不会同时输出 Content，
                    # 如果不处理，_running_summary 将永远是空的或过时的
                    if not output_text.strip():
                        _auto_summary_parts = []
                        if _running_summary:
                            _auto_summary_parts.append(_running_summary[:400])
                        _status = "失败" if is_error else "成功"
                        _auto_summary_parts.append(
                            f"第{effective_round}轮: {_last_intent} → {_status}。"
                            f"结果: {str(tool_result)[:200]}"
                        )
                        _running_summary = "\n".join(_auto_summary_parts)[:800]

                    # 如果还有更多工具调用，在下一轮执行
                    if len(tool_calls) > 1:
                        self._emit(ProgressEvent.DEBUG_INFO,
                                   f"本轮共 {len(tool_calls)} 个工具调用，仅执行第1个以保持 CoT 粒度")

                    continue

                # ═══ 既无工具调用也无 [Output] 的情况: 当有文本输出时返回它 ═══
                if output_text.strip():
                    cleaned_output = await self._reasoning.clean_executor_output(
                        output_text, action.description or action.name, self.config.depth
                    )
                    result = {
                        "output": cleaned_output, "llm_output": output_text, "status": "SUCCESS",
                        "tool_results": tool_results if tool_results else None,
                    }
                    return result
                break

            # 循环结束仍未返回:
            if result:
                return result
            return {
                "status": "FAILURE",
                "error": f"执行 {max_react_rounds} 轮后未产出有效结果",
                "tool_results": tool_results,
            }

        finally:
            # ── Phase C: 清理工具实例 ──
            for tool_id, tool in tool_instances.items():
                try:
                    await tool.cleanup()
                except Exception:
                    pass

    async def _execute_tool_call(
        self,
        tool_call: dict,
        tool_instances: dict,
    ) -> Any:
        """
        执行已解析的工具调用。
        """
        tool_id = tool_call.get("tool", "")
        params = tool_call.get("params", {})

        if not isinstance(params, dict):
            params = {"input": str(params)} if params else {}

        if tool_id in tool_instances:
            try:
                return await tool_instances[tool_id].execute(params)
            except Exception as e:
                return {"error": f"工具 {tool_id} 执行失败: {str(e)}"}

        try:
            return await self._tool_factory.create_and_execute(tool_id, params)
        except Exception as e:
            return {"error": f"工具 {tool_id} 不可用或执行失败: {str(e)}"}

    def _collect_bus_data(self, action: PDDLAction) -> Dict[str, str]:
        """从 bus 收集 action.references 指定的数据"""
        bus_data: Dict[str, str] = {}
        references = action.params.get("references", [])

        for ref in references:
            # 精确匹配: 在当前节点的 bus 条目中
            entry = self.bus.get_task(f"{self.node_id}:{ref}")
            if entry and isinstance(entry, dict):
                bus_data[ref] = str(entry.get("value", ""))
                continue

            # 全局查找: 遍历所有节点的条目
            all_matches = self.bus.query_tasks(ref)
            if all_matches:
                # 取第一个匹配
                first_key = next(iter(all_matches))
                first_val = all_matches[first_key]
                if isinstance(first_val, dict):
                    bus_data[ref] = str(first_val.get("value", ""))
                else:
                    bus_data[ref] = str(first_val)

        return bus_data

    # =====================================================================
    # DELEGATION 执行 (分派子分支)
    # =====================================================================

    async def _handle_delegation(self, action: PDDLAction) -> Dict[str, Any]:
        """派遣子分支执行任务"""
        params = action.params if isinstance(action.params, dict) else {"goal": str(action.params)}

        # 构建子分支 goal
        child_goal = str(params.get("goal", action.description))
        bus_index = params.get("bus_index", action.name)

        # 注入 references 数据
        bus_data = self._collect_bus_data(action)
        if bus_data:
            ref_text = "\n\n".join(f"[{k}]:\n{v}" for k, v in bus_data.items())
            child_goal += f"\n\n[References]:\n{ref_text}"

        # 注入 applicable_requirements
        app_reqs = params.get("applicable_requirements", [])
        if app_reqs:
            child_goal += "\n\n[Requirements]:\n" + "\n".join(f"- {r}" for r in app_reqs)

        # 注入 output_format
        out_fmt = params.get("output_format", "")
        if out_fmt:
            child_goal += f"\n\n[Output_format]:\n{out_fmt}"

        # 注入 bus_index 要求
        child_goal += (
            f"\n\n[Bus_index]:\n"
            f"你的最终产出必须以索引 '{bus_index}' 上传到总线。"
        )

        # 构建子节点 ID
        base = self.node_id.split(":")[0] if ":" in self.node_id else self.node_id
        if base == "system_root":
            child_idx = len(self._active_children) + len(self._child_results) + 1
            child_id = f"branch_{child_idx}:{action.name}"
        else:
            parts = base.split("_", 1)
            prefix = parts[-1] if len(parts) > 1 else base
            child_idx = len(self._active_children) + len(self._child_results) + 1
            child_id = f"{base}.{child_idx}:{action.name}"

        self._emit(ProgressEvent.BRANCH_SPAWNING,
                   f"创建子分支 [{child_id}] 目标: {child_goal[:200]}...")
        self._emit(ProgressEvent.DEBUG_INFO,
                   f"子分支完整指令:\n{child_goal}")

        child_config = NodeConfig(
            node_id=child_id,
            parent_id=self.node_id,
            role=NodeRole.BRANCH,
            display_name=params.get("role", "Sub-Agent"),
            goal=child_goal,
            depth=self.config.depth + 1,
            max_depth=self.config.max_depth,
            max_retries=self.config.max_retries,
            init_mode=InitMode.DYNAMIC_INJECT,
        )

        child_node = AgentNode(
            config=child_config, bus=self.bus,
            skills_registry=self._skills, llm_client=self._llm_client,
            tool_factory=self._tool_factory, progress_callback=self._progress,
        )

        task = asyncio.create_task(child_node.run())
        self._active_children[action.name] = task

        return {"status": "DISPATCHED", "child_id": child_id, "bus_index": bus_index}

    # =====================================================================
    # COORDINATION 执行 (等待子分支)
    # =====================================================================

    async def _handle_coordination(self, action: PDDLAction) -> Dict[str, Any]:
        """等待所有活跃子分支完成，收集结果（动态超时）"""
        child_count = len(self._active_children)
        self._emit(ProgressEvent.BRANCH_WAITING,
                   f"等待 {child_count} 个子分支完成...")

        # ★ 动态超时参数
        base_timeout = 600       # 基础: 10 分钟
        activity_window = 120    # 活跃窗口: 2 分钟内有新输出就不算超时
        extension_secs = 180     # 每次延长: 3 分钟
        max_extensions = 3       # 最多延长 3 次
        poll_interval = 30       # 轮询间隔: 30 秒

        synced_results: Dict[str, Any] = {}

        for child_name, child_task in list(self._active_children.items()):
            try:
                # ★ 动态超时轮询: 不一次性 wait_for，而是分段检查
                import time
                start_time = time.monotonic()
                deadline = start_time + base_timeout
                extensions_used = 0
                result = None

                while True:
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        # 基础时间到了，检查是否有活跃输出
                        if extensions_used < max_extensions:
                            # 检查 bus 上该子分支是否有最近数据
                            bus_keys = self.bus.list_task_keys()
                            child_prefix = child_name.split(":")[0] if ":" not in child_name else child_name
                            has_recent = False
                            for key in bus_keys:
                                if child_name in key or child_prefix in key:
                                    has_recent = True
                                    break

                            # 如果子任务仍未完成但 bus 有数据 → 延长
                            if has_recent and not child_task.done():
                                extensions_used += 1
                                deadline = time.monotonic() + extension_secs
                                elapsed = int(time.monotonic() - start_time)
                                self._emit(ProgressEvent.DEBUG_INFO,
                                           f"子分支 [{child_name}] 已运行 {elapsed}s，"
                                           f"检测到活跃产出，延长 {extension_secs}s "
                                           f"(第{extensions_used}/{max_extensions}次)")
                                continue
                        # 真的超时了
                        if not child_task.done():
                            elapsed = int(time.monotonic() - start_time)
                            self._logger.warning(
                                f"子分支 {child_name} 超时 ({elapsed}s, "
                                f"延长{extensions_used}次)")
                            child_task.cancel()

                            # ★ 超时但尝试收集 bus 上的部分产出
                            partial_output = await self._collect_partial_bus_output(child_name)
                            synced_results[child_name] = {
                                "status": "TIMEOUT",
                                "error": f"{child_name} 超时 ({elapsed}s, 延长{extensions_used}次)",
                                "partial_output": partial_output,
                            }
                            break

                    # 短暂等待，看 task 是否完成
                    wait_time = min(poll_interval, max(remaining, 1))
                    done, _ = await asyncio.wait(
                        {child_task}, timeout=wait_time
                    )
                    if done:
                        result = child_task.result()
                        break

                if result is not None:
                    synced_results[child_name] = (
                        result if isinstance(result, dict) else {"output": str(result)}
                    )
                    self._child_results[child_name] = synced_results[child_name]
                    self._emit(ProgressEvent.DEBUG_INFO,
                               f"子分支 [{child_name}] 已完成")

            except asyncio.CancelledError:
                partial = await self._collect_partial_bus_output(child_name)
                synced_results[child_name] = {
                    "status": "TIMEOUT", "error": f"{child_name} 被取消",
                    "partial_output": partial,
                }
            except Exception as e:
                synced_results[child_name] = {"status": "FAILURE", "error": str(e)}

        self._active_children.clear()

        # ★ 清理僵尸节点: 注销已完成的子节点
        for child_name, child_result in synced_results.items():
            if isinstance(child_result, dict):
                cid = child_result.get("node_id", "")
                if cid:
                    await self.bus.deregister_node(cid)

        self._emit(ProgressEvent.BRANCH_COLLECTED,
                   f"已收集 {len(synced_results)} 个子分支结果")

        # ★ 索引对齐: 将子分支在 bus 上的实际产出拷贝到父节点的 bus 命名空间
        for child_name, child_result in synced_results.items():
            self._execution_state[child_name] = child_result
            # ★ 精确寻址: 从 _execution_state 中提取 child_id
            deleg_state = self._execution_state.get(child_name, {})
            exact_child_id = ""
            if isinstance(deleg_state, dict):
                exact_child_id = deleg_state.get("child_id", "")
            # 查找该子分支在 bus 上保存的数据
            if exact_child_id:
                child_bus_entries = self.bus.query_tasks(f"{exact_child_id}:")
            else:
                # 降级: 尝试用 child_name 或 branch_N 前缀
                child_bus_entries = self.bus.query_tasks(child_name)
                if not child_bus_entries:
                    parts = child_name.split(":")
                    if parts:
                        child_bus_entries = self.bus.query_tasks(parts[0])
            for bus_key, bus_val in child_bus_entries.items():
                val = bus_val.get("value", "")
                if not isinstance(val, str) or len(val.strip()) < 20:
                    continue
                # 从 bus_key 中提取步骤产出的索引名
                # 格式: "branch_N:step_name:bus_index_key"
                key_parts = bus_key.split(":")
                if len(key_parts) >= 3:
                    output_key = key_parts[-1]  # 最后一段是 bus_index
                    # 跳过内部元数据 key
                    if output_key.startswith("_") or output_key in ("requirements", "tasks"):
                        continue
                    if output_key.startswith("task_"):
                        continue
                    # 写入父节点的对应位置
                    parent_bus_key = f"{self.node_id}:{output_key}"
                    existing = self.bus.get_task(parent_bus_key)
                    existing_val = existing.get("value", "") if existing else ""
                    # 只有当父节点位置为空或更短时才覆盖
                    if not existing_val or len(str(existing_val)) < len(val):
                        await self.bus.post_task(parent_bus_key, {
                            "value": val[:8000],
                            "type": "delegation_output",
                            "source": bus_key,
                            "node_id": self.node_id,
                        })
                        self._emit(ProgressEvent.DEBUG_INFO,
                                   f"[COORDINATION] 回写 {bus_key} → {parent_bus_key} "
                                   f"({len(val)}字)")

        return {
            "status": "SUCCESS",
            "synced_results": synced_results,
        }

    async def _collect_partial_bus_output(self, child_name: str) -> str:
        """从 bus 收集超时子分支的部分产出"""
        try:
            bus_keys = self.bus.list_task_keys()
            partial_parts = []
            for key in bus_keys:
                if child_name in key:
                    data = self.bus.get_task(key)
                    if data and isinstance(data, dict):
                        val = data.get("value", "")
                        if val and len(str(val)) > 20:
                            partial_parts.append(f"[{key}]: {str(val)[:500]}")
            return "\n".join(partial_parts) if partial_parts else ""
        except Exception:
            return ""

    # =====================================================================
    # 基础设施 (初始化 / 注册 / 心跳 / 清理)
    # =====================================================================

    async def _initialize(self) -> None:
        reg = NodeRegistration(
            node_id=self.node_id, parent_id=self.config.parent_id,
            role=self.config.role, display_name=self.config.display_name,
            state=NodeState.PENDING, goal=self.config.goal,
            depth=self.config.depth,
        )
        await self.bus.register_node(reg)
        await self._set_state(NodeState.INIT)

        if self.config.init_mode in (InitMode.TEMPLATE_REF, InitMode.HYBRID_EXTEND):
            if self.config.template_ref:
                template = get_role_template(self.config.template_ref)
                if template:
                    if not self.config.instructions:
                        self.config.instructions = template.get("instructions")

        await self._setup_subscriptions()

    async def _setup_subscriptions(self) -> None:
        sub_id = self.bus.subscribe(
            subscriber_id=self.node_id,
            topics={BusTopic.NODE_KILL},
            callback=self._on_kill_signal,
            filter_receiver=True,
        )
        self._subscription_ids.append(sub_id)

        if self.is_system:
            sub_id = self.bus.subscribe(
                subscriber_id=self.node_id,
                topics={BusTopic.BRANCH_FAILED, BusTopic.BRANCH_ESCALATE},
                callback=self._on_system_event,
                filter_receiver=False,
            )
            self._subscription_ids.append(sub_id)

    async def kill(self) -> None:
        self._cancellation_event.set()
        for child_id, task in self._active_children.items():
            if not task.done():
                task.cancel()

    async def _on_kill_signal(self, envelope: EventEnvelope) -> None:
        await self.kill()

    async def _on_system_event(self, envelope: EventEnvelope) -> None:
        if envelope.topic == BusTopic.BRANCH_ESCALATE:
            await self._escalation_queue.put(envelope)

    async def _report_result(self, result: Dict[str, Any]) -> None:
        try:
            await self.bus.publish(EventEnvelope(
                topic=BusTopic.BRANCH_RESULT,
                sender_id=self.node_id,
                receiver_id=self.config.parent_id,
                payload=result,
            ))
        except Exception as e:
            self._logger.warning(f"Report result failed: {e}")

    async def _report_failure(self, error: str) -> None:
        try:
            await self.bus.publish(EventEnvelope(
                topic=BusTopic.BRANCH_FAILED,
                sender_id=self.node_id,
                receiver_id=self.config.parent_id,
                payload={"error": error, "node_id": self.node_id},
            ))
        except Exception as e:
            self._logger.warning(f"Report failure failed: {e}")

    async def _set_state(self, new_state: NodeState) -> None:
        self._state = new_state
        await self.bus.update_node_state(self.node_id, new_state)

    async def _heartbeat_loop(self) -> None:
        while not self._cancellation_event.is_set():
            try:
                await asyncio.wait_for(
                    self._cancellation_event.wait(), timeout=30
                )
            except asyncio.TimeoutError:
                await self.bus.update_node_state(self.node_id, self._state)

    async def _cleanup(self) -> None:
        self._cancellation_event.set()
        if self._heartbeat_task and not self._heartbeat_task.done():
            self._heartbeat_task.cancel()
        for sub_id in self._subscription_ids:
            self.bus.unsubscribe(sub_id)
        for child_id, task in self._active_children.items():
            if not task.done():
                task.cancel()

    def _format_plan(self, plan: PDDLPlan) -> str:
        lines = [
            f"{len(plan.actions)} 步 "
            f"(LOCAL={len(plan.local_actions)}, "
            f"分支={len(plan.delegation_actions)}, "
            f"同步={len(plan.coordination_actions)})"
        ]
        for a in plan.actions:
            scope_icon = {"LOCAL": "本地", "DELEGATION": "→分支", "COORDINATION": "同步"}
            icon = scope_icon.get(a.scope.value, "?")
            refs = a.params.get("references", [])
            bus_idx = a.params.get("bus_index", "")
            line = f"    {a.step_id}. [{icon}] {a.description[:60]}"
            if bus_idx:
                line += f" → bus[{bus_idx}]"
            if refs:
                line += f" (读取: {refs})"
            lines.append(line)
        return "\n".join(lines)

    def __repr__(self) -> str:
        return (
            f"<AgentNode {self.node_id} state={self._state.value} "
            f"depth={self.config.depth}>"
        )