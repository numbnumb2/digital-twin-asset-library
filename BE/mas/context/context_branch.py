"""
mas.context.context_branch
===========================
局部私有工作区 —— 每个 AgentNode 内部的隔离上下文。

职责:
- 存储 Reasoning 的思考草稿 (CoT)
- 缓存局部 RAG 检索回来的背景知识
- 维护提示词模板与局部状态
- 节点销毁时，非高价值数据由 GC 清理

关键约束:
- 绝对隔离：内容绝不泄露到 Context_bus
- 只有所属节点可读写
"""

from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from typing import Any, Dict, List, Optional

from mas.core.enums import ContextCategory
from mas.core.protocols import ContextEntry, _new_id, _now_ts


class ContextBranch:
    """
    节点局部上下文管理器。

    按 ContextCategory 分区存储，支持:
    - 分类写入/读取
    - 容量管理与自动裁剪
    - GC 清理（保留高价值条目）
    - 上下文切片导出（供 Reasoning 使用）
    """

    def __init__(
        self,
        owner_node_id: str,
        max_entries_per_category: int = 200,
        max_total_entries: int = 1000,
    ):
        self._owner_id = owner_node_id
        self._max_per_cat = max_entries_per_category
        self._max_total = max_total_entries
        self._store: Dict[ContextCategory, List[ContextEntry]] = defaultdict(list)
        self._lock = asyncio.Lock()
        self._logger = logging.getLogger(f"ContextBranch.{owner_node_id}")

    @property
    def owner_id(self) -> str:
        return self._owner_id

    # -------------------------------------------------------------------------
    # 写入
    # -------------------------------------------------------------------------

    async def write(
        self,
        category: ContextCategory,
        content: Any,
        is_high_value: bool = False,
    ) -> ContextEntry:
        """写入一条上下文记录"""
        entry = ContextEntry(
            producer_id=self._owner_id,
            category=category,
            content=content,
            is_high_value=is_high_value,
        )
        async with self._lock:
            bucket = self._store[category]
            bucket.append(entry)
            # 自动裁剪：超过分类上限时移除最旧的非高价值条目
            if len(bucket) > self._max_per_cat:
                self._prune_bucket(bucket)
        return entry

    async def write_thought(self, thought: str, is_high_value: bool = False) -> ContextEntry:
        """快捷方式：写入思维链条目"""
        return await self.write(ContextCategory.THOUGHT_CHAIN, thought, is_high_value)

    async def write_action_log(self, step_id: int, action_name: str, result: Any) -> ContextEntry:
        """快捷方式：写入动作执行日志"""
        return await self.write(ContextCategory.ACTION_LOG, {
            "step_id": step_id,
            "action": action_name,
            "result": str(result)[:2000],
            "timestamp": _now_ts(),
        })

    # -------------------------------------------------------------------------
    # 读取
    # -------------------------------------------------------------------------

    async def read(
        self,
        categories: Optional[List[ContextCategory]] = None,
        limit: Optional[int] = None,
    ) -> List[ContextEntry]:
        """
        按分类读取条目。
        categories=None 时返回全部。
        结果按时间戳升序排列。
        """
        async with self._lock:
            if categories is None:
                entries = []
                for bucket in self._store.values():
                    entries.extend(bucket)
            else:
                entries = []
                for cat in categories:
                    entries.extend(self._store.get(cat, []))

            entries.sort(key=lambda e: e.timestamp)
            if limit:
                entries = entries[-limit:]
            return entries

    async def read_latest(self, category: ContextCategory, n: int = 1) -> List[ContextEntry]:
        """读取某分类最新的 n 条记录"""
        async with self._lock:
            bucket = self._store.get(category, [])
            return bucket[-n:]

    async def get_thought_chain(self, limit: int = 50) -> List[str]:
        """导出思维链为字符串列表"""
        entries = await self.read([ContextCategory.THOUGHT_CHAIN], limit=limit)
        return [str(e.content) for e in entries]

    # -------------------------------------------------------------------------
    # 上下文切片导出 (供 Reasoning 构建 Prompt)
    # -------------------------------------------------------------------------

    async def export_slice_for_scope(self, scope: str) -> Dict[str, Any]:
        """
        根据动作作用域导出上下文切片。

        - LOCAL (Worker Mode): CoT + ACTION_LOG + 具体数据
        - DELEGATION (Manager Mode): ASSESSMENT + PDDL_PLAN + 高层状态
        - COORDINATION: FINAL_RESULT + ACTION_LOG 聚合视图
        """
        if scope == "LOCAL":
            thoughts = await self.read([ContextCategory.THOUGHT_CHAIN], limit=20)
            actions = await self.read([ContextCategory.ACTION_LOG], limit=30)
            return {
                "thought_chain": [e.content for e in thoughts],
                "action_history": [e.content for e in actions],
            }
        elif scope == "DELEGATION":
            assessments = await self.read([ContextCategory.ASSESSMENT])
            plans = await self.read([ContextCategory.PDDL_PLAN])
            return {
                "assessments": [e.content for e in assessments],
                "plans": [e.content for e in plans],
            }
        elif scope == "COORDINATION":
            results = await self.read([ContextCategory.FINAL_RESULT])
            actions = await self.read([ContextCategory.ACTION_LOG])
            return {
                "results": [e.content for e in results],
                "action_summary": [e.content for e in actions[-20:]],
            }
        else:
            return {}

    async def build_llm_context(
        self,
        goal: str,
        current_step: str = "",
        max_tokens_estimate: int = 4000,
    ) -> str:
        """
        构建供 LLM 调用的完整上下文字符串。

        包含:
        1. 任务目标
        2. 评估结论 (如有)
        3. 执行计划摘要 (如有)
        4. 已完成步骤的结果 (按时间倒序, 截断到 token 预算)
        5. 当前步骤说明

        返回: 格式化的上下文文本
        """
        parts: List[str] = []

        # 1. 任务信息
        parts.append(f"【任务目标】\n{goal}")

        # 2. 评估结论
        assessments = await self.read([ContextCategory.ASSESSMENT], limit=1)
        if assessments:
            content = assessments[-1].content
            if isinstance(content, dict):
                parts.append(f"\n【评估结论】\n复杂度: {content.get('complexity', 'N/A')}, "
                           f"意图: {content.get('intent', 'N/A')}")
            else:
                parts.append(f"\n【评估结论】\n{str(content)[:200]}")

        # 3. 执行计划
        plans = await self.read([ContextCategory.PDDL_PLAN], limit=1)
        if plans:
            content = plans[-1].content
            if isinstance(content, dict):
                actions = content.get("actions", [])
                if actions:
                    parts.append(f"\n【执行计划】共 {len(actions)} 步")

        # 4. 已完成步骤结果 (最重要: 给 LLM 看之前做了什么)
        action_logs = await self.read([ContextCategory.ACTION_LOG], limit=20)
        if action_logs:
            parts.append("\n【已完成步骤】")
            char_budget = max_tokens_estimate * 3  # 粗估 1 token ≈ 3 chars
            used = 0
            for entry in action_logs:
                content = entry.content
                if isinstance(content, dict):
                    step_name = content.get("action", "?")
                    result_str = str(content.get("result", ""))[:300]
                    line = f"  [{step_name}]: {result_str}"
                else:
                    line = f"  {str(content)[:300]}"
                if used + len(line) > char_budget:
                    parts.append("  ... (更早的步骤已截断)")
                    break
                parts.append(line)
                used += len(line)

        # 5. 当前步骤
        if current_step:
            parts.append(f"\n【当前步骤】\n{current_step}")

        return "\n".join(parts)

    # -------------------------------------------------------------------------
    # 统计与 GC
    # -------------------------------------------------------------------------

    @property
    def total_entries(self) -> int:
        return sum(len(b) for b in self._store.values())

    async def gc(self, keep_high_value: bool = True) -> int:
        """
        垃圾回收。清理非高价值数据。
        返回清理的条目数。
        """
        cleaned = 0
        async with self._lock:
            for cat in list(self._store.keys()):
                bucket = self._store[cat]
                if keep_high_value:
                    new_bucket = [e for e in bucket if e.is_high_value]
                else:
                    new_bucket = []
                cleaned += len(bucket) - len(new_bucket)
                self._store[cat] = new_bucket
        self._logger.info(f"GC cleaned {cleaned} entries (keep_high_value={keep_high_value})")
        return cleaned

    async def clear(self):
        """完全清空（节点销毁时调用）"""
        async with self._lock:
            self._store.clear()

    # -------------------------------------------------------------------------
    # 内部方法
    # -------------------------------------------------------------------------

    def _prune_bucket(self, bucket: List[ContextEntry]):
        """裁剪桶：保留高价值条目 + 最新的半数普通条目"""
        high_value = [e for e in bucket if e.is_high_value]
        normal = [e for e in bucket if not e.is_high_value]
        keep_count = self._max_per_cat // 2
        pruned = high_value + normal[-keep_count:]
        bucket.clear()
        bucket.extend(pruned)

    def __repr__(self) -> str:
        cats = {k.value: len(v) for k, v in self._store.items() if v}
        return f"<ContextBranch owner={self._owner_id} entries={self.total_entries} cats={cats}>"