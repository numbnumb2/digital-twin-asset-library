"""
mas.context.context_bus
========================
全局异步事件总线 / 黑板系统。

职责:
- 全局任务墙：记录 System 拆解的宏观任务状态
- 节点注册表与状态机：动态记录各 Branch 的存活状态、当前任务和 TTL
- 标准化事件流：所有通信遵循 EventEnvelope 协议
- 支持 Topic 订阅、Correlation_ID 配对、TTL 过期清理

关键设计:
- 采用 asyncio.Queue + 订阅者模式实现异步解耦
- 区块隔离：不同 Topic 独立的订阅通道
- 接收方自主决定是否响应，避免死锁
"""

from __future__ import annotations

import asyncio
import logging
from collections import defaultdict
from pathlib import Path
from typing import Any, Callable, Coroutine, Dict, List, Optional, Set

from mas.core.enums import BusTopic, NodeRole, NodeState, DEFAULT_TTL_SECONDS
from mas.core.protocols import (
    EventEnvelope,
    NodeRegistration,
    _new_id,
    _now_ts,
)

_BE_DIR = Path(__file__).resolve().parent.parent.parent
DEFAULT_SNAPSHOT_DIR = str(_BE_DIR / "bus_snapshots")

# 订阅者回调类型
SubscriberCallback = Callable[[EventEnvelope], Coroutine[Any, Any, None]]


class Subscription:
    """单个订阅描述"""

    def __init__(
        self,
        sub_id: str,
        subscriber_id: str,
        topics: Set[BusTopic],
        callback: SubscriberCallback,
        filter_receiver: bool = True,
    ):
        self.sub_id = sub_id
        self.subscriber_id = subscriber_id
        self.topics = topics
        self.callback = callback
        self.filter_receiver = filter_receiver  # 是否只接收发给自己的消息


class ContextBus:
    """
    全局事件总线实现。

    核心接口:
    - publish()       : 发布事件信封到总线
    - subscribe()     : 订阅特定 Topic 的事件
    - unsubscribe()   : 取消订阅
    - request()       : 发布请求并等待 correlation_id 匹配的响应
    - register_node() : 节点注册到全局注册表
    - update_node()   : 更新节点状态
    - get_node_info() : 查询节点元信息
    """

    def __init__(self, max_history: int = 10000):
        self._logger = logging.getLogger("ContextBus")

        # 事件历史（用于审计/debug）
        self._history: List[EventEnvelope] = []
        self._max_history = max_history

        # 订阅注册表: topic -> [Subscription]
        self._subscriptions: Dict[BusTopic, List[Subscription]] = defaultdict(list)

        # Correlation 等待表: correlation_id -> asyncio.Future
        self._pending_requests: Dict[str, asyncio.Future] = {}

        # 节点注册表
        self._node_registry: Dict[str, NodeRegistration] = {}

        # 全局任务墙
        self._task_wall: Dict[str, Dict[str, Any]] = {}

        # 总线锁
        self._lock = asyncio.Lock()

    # =========================================================================
    # 事件发布
    # =========================================================================

    async def publish(self, envelope: EventEnvelope) -> None:
        """
        发布事件到总线。
        自动分发给匹配 Topic 的订阅者。
        """
        if envelope.is_expired():
            self._logger.warning(f"Dropping expired event: {envelope.event_id} topic={envelope.topic}")
            return

        # 记录历史
        async with self._lock:
            self._history.append(envelope)
            if len(self._history) > self._max_history:
                self._history = self._history[-self._max_history:]

        self._logger.debug(
            f"[BUS] {envelope.topic.value} | "
            f"{envelope.sender_id} -> {envelope.receiver_id or '*'} | "
            f"corr={envelope.correlation_id}"
        )

        # 检查是否有在等待此 correlation_id 的 request()
        if envelope.correlation_id and envelope.correlation_id in self._pending_requests:
            future = self._pending_requests.pop(envelope.correlation_id)
            if not future.done():
                future.set_result(envelope)

        # 分发给订阅者
        subscribers = self._subscriptions.get(envelope.topic, [])
        dispatch_tasks = []
        for sub in subscribers:
            # 过滤：如果启用了 filter_receiver，只发给目标接收者
            if sub.filter_receiver and envelope.receiver_id:
                if envelope.receiver_id != sub.subscriber_id:
                    continue
            # 不发给自己
            if envelope.sender_id == sub.subscriber_id:
                continue
            dispatch_tasks.append(self._safe_dispatch(sub, envelope))

        if dispatch_tasks:
            await asyncio.gather(*dispatch_tasks)

    async def _safe_dispatch(self, sub: Subscription, envelope: EventEnvelope) -> None:
        """安全分发，捕获订阅者回调中的异常"""
        try:
            await sub.callback(envelope)
        except Exception as e:
            self._logger.error(
                f"Subscriber {sub.subscriber_id} failed on {envelope.topic}: {e}"
            )

    # =========================================================================
    # 订阅管理
    # =========================================================================

    def subscribe(
        self,
        subscriber_id: str,
        topics: Set[BusTopic],
        callback: SubscriberCallback,
        filter_receiver: bool = True,
    ) -> str:
        """
        订阅指定 Topic。返回 subscription_id。
        filter_receiver=True: 只接收 receiver_id == subscriber_id 的定向消息
        filter_receiver=False: 接收该 Topic 的所有消息（如 Memo 旁路监听）
        """
        sub_id = _new_id()
        sub = Subscription(sub_id, subscriber_id, topics, callback, filter_receiver)
        for topic in topics:
            self._subscriptions[topic].append(sub)
        self._logger.info(f"Subscribed {subscriber_id} to {[t.value for t in topics]} (sub={sub_id})")
        return sub_id

    def unsubscribe(self, sub_id: str) -> None:
        """取消订阅"""
        for topic in list(self._subscriptions.keys()):
            self._subscriptions[topic] = [
                s for s in self._subscriptions[topic] if s.sub_id != sub_id
            ]

    def unsubscribe_all(self, subscriber_id: str) -> None:
        """移除某节点的全部订阅"""
        for topic in list(self._subscriptions.keys()):
            self._subscriptions[topic] = [
                s for s in self._subscriptions[topic] if s.subscriber_id != subscriber_id
            ]

    # =========================================================================
    # 请求-响应模式 (阻塞等待配对)
    # =========================================================================

    async def request(
        self,
        envelope: EventEnvelope,
        timeout: Optional[float] = None,
    ) -> Optional[EventEnvelope]:
        """
        发布请求并等待匹配 correlation_id 的响应。
        timeout=None 时使用 envelope.ttl。
        """
        corr_id = envelope.correlation_id or envelope.event_id
        envelope.correlation_id = corr_id

        loop = asyncio.get_running_loop()
        future: asyncio.Future = loop.create_future()
        self._pending_requests[corr_id] = future

        # 发布请求
        await self.publish(envelope)

        # 等待响应
        effective_timeout = timeout or envelope.ttl
        try:
            result = await asyncio.wait_for(future, timeout=effective_timeout)
            return result
        except asyncio.TimeoutError:
            self._pending_requests.pop(corr_id, None)
            self._logger.warning(f"Request timeout: corr_id={corr_id}, topic={envelope.topic}")
            return None

    # =========================================================================
    # 节点注册表
    # =========================================================================

    async def register_node(self, registration: NodeRegistration) -> None:
        """注册节点到全局注册表"""
        async with self._lock:
            self._node_registry[registration.node_id] = registration
        self._logger.info(
            f"Node registered: {registration.node_id} "
            f"role={registration.role.value} state={registration.state.value}"
        )
        # 广播注册事件
        await self.publish(EventEnvelope(
            topic=BusTopic.NODE_STATE_CHANGE,
            sender_id=registration.node_id,
            payload={
                "node_id": registration.node_id,
                "state": registration.state.value,
                "event": "REGISTERED",
            },
        ))

    async def update_node_state(self, node_id: str, new_state: NodeState) -> None:
        """更新节点状态"""
        old_state = new_state  # default fallback
        async with self._lock:
            if node_id in self._node_registry:
                old_state = self._node_registry[node_id].state
                self._node_registry[node_id].state = new_state
                self._node_registry[node_id].last_heartbeat = _now_ts()
            else:
                self._logger.warning(f"Node {node_id} not in registry, skipping state update")
                return

        self._logger.debug(f"Node {node_id}: {old_state.value} -> {new_state.value}")
        await self.publish(EventEnvelope(
            topic=BusTopic.NODE_STATE_CHANGE,
            sender_id=node_id,
            payload={
                "node_id": node_id,
                "old_state": old_state.value,
                "new_state": new_state.value,
            },
        ))

    async def heartbeat(self, node_id: str) -> None:
        """更新节点心跳时间戳"""
        async with self._lock:
            if node_id in self._node_registry:
                self._node_registry[node_id].last_heartbeat = _now_ts()

    def get_node_info(self, node_id: str) -> Optional[NodeRegistration]:
        """查询节点元信息"""
        return self._node_registry.get(node_id)

    def get_children(self, parent_id: str) -> List[NodeRegistration]:
        """获取某节点的所有直接子节点"""
        return [
            reg for reg in self._node_registry.values()
            if reg.parent_id == parent_id
        ]

    def get_all_nodes(self) -> List[NodeRegistration]:
        """获取所有注册节点"""
        return list(self._node_registry.values())

    def get_alive_nodes(self) -> List[NodeRegistration]:
        """获取所有存活节点"""
        return [reg for reg in self._node_registry.values() if reg.is_alive() and not reg.is_terminal()]

    async def deregister_node(self, node_id: str) -> None:
        """移除节点注册"""
        async with self._lock:
            self._node_registry.pop(node_id, None)
        self.unsubscribe_all(node_id)

    # =========================================================================
    # 全局任务墙
    # =========================================================================

    async def post_task(self, task_id: str, task_info: Dict[str, Any]) -> None:
        """在全局任务墙发布/更新任务"""
        async with self._lock:
            self._task_wall[task_id] = {
                **task_info,
                "updated_at": _now_ts(),
            }

    def get_task(self, task_id: str) -> Optional[Dict[str, Any]]:
        """查询任务墙上的任务"""
        return self._task_wall.get(task_id)

    def get_all_tasks(self) -> Dict[str, Dict[str, Any]]:
        """获取全局任务墙"""
        return dict(self._task_wall)

    def query_tasks(self, prefix: str) -> Dict[str, Dict[str, Any]]:
        """按前缀查询 task_wall 条目，支持层级发现。

        例: query_tasks("system_root:generate") → 所有以 "system_root:generate" 开头的产出
        用于子分支模糊查找兄弟/父级节点的数据。
        """
        return {k: v for k, v in self._task_wall.items() if k.startswith(prefix)}

    def list_task_keys(self, node_prefix: str = "") -> List[str]:
        """列出 task_wall 中的所有 key (可按 node 前缀过滤)。

        Args:
            node_prefix: 可选前缀过滤 (如 "system_root" 仅返回该节点的 key)

        Returns:
            匹配的 key 列表
        """
        if not node_prefix:
            return list(self._task_wall.keys())
        return [k for k in self._task_wall.keys() if k.startswith(node_prefix)]

    def get_task_index(self) -> Dict[str, List[str]]:
        """返回层级索引: {node_id: [step.key1, step.key2, ...]}

        将 flat key "node_id:step.key" 按 node_id 分组，
        方便子分支了解每个节点发布了哪些数据。
        """
        index: Dict[str, List[str]] = {}
        for key in self._task_wall.keys():
            if ":" in key:
                node_id, step_key = key.split(":", 1)
                index.setdefault(node_id, []).append(step_key)
            else:
                index.setdefault("_global", []).append(key)
        return index

    # =========================================================================
    # 死节点检测
    # =========================================================================

    async def detect_dead_nodes(self) -> List[str]:
        """检测超时未心跳的节点"""
        dead = []
        async with self._lock:
            for node_id, reg in self._node_registry.items():
                if not reg.is_terminal() and not reg.is_alive():
                    dead.append(node_id)
        return dead

    # =========================================================================
    # 历史查询 (Debug/Audit)
    # =========================================================================

    def query_history(
        self,
        topic: Optional[BusTopic] = None,
        sender_id: Optional[str] = None,
        receiver_id: Optional[str] = None,
        correlation_id: Optional[str] = None,
        limit: int = 100,
    ) -> List[EventEnvelope]:
        """查询事件历史"""
        results = self._history
        if topic:
            results = [e for e in results if e.topic == topic]
        if sender_id:
            results = [e for e in results if e.sender_id == sender_id]
        if receiver_id:
            results = [e for e in results if e.receiver_id == receiver_id]
        if correlation_id:
            results = [e for e in results if e.correlation_id == correlation_id]
        return results[-limit:]

    def __repr__(self) -> str:
        alive = len(self.get_alive_nodes())
        total = len(self._node_registry)
        return (
            f"<ContextBus nodes={alive}/{total} "
            f"history={len(self._history)} tasks={len(self._task_wall)}>"
        )

    # =========================================================================
    # 节点树上下文
    # =========================================================================

    def build_node_tree_context(self, node_id: str) -> str:
        """
        构建当前节点在任务树中的位置上下文。

        输出示例:
        ```
        任务树位置:
          [ROOT] system_root (depth=0, EXECUTING): 请给我一个md文件...
            ├─ [BRANCH] branch_easy (depth=1, EXECUTING): 收集3道简单题
            ├─ [BRANCH] branch_medium (depth=1, EXECUTING): 收集4道中等题  ← 当前节点
            └─ [BRANCH] branch_hard (depth=1, PENDING): 收集3道困难题
        ```

        Returns:
            格式化的树位置文本, 或空字符串
        """
        current_reg = self._node_registry.get(node_id)
        if not current_reg:
            return ""

        # 1. 构建从 root 到当前节点的祖先链
        ancestor_chain = []
        walk_id = node_id
        visited = set()
        while walk_id and walk_id not in visited:
            visited.add(walk_id)
            reg = self._node_registry.get(walk_id)
            if reg:
                ancestor_chain.append(reg)
                walk_id = reg.parent_id
            else:
                break
        ancestor_chain.reverse()  # root first

        if not ancestor_chain:
            return ""

        lines = ["任务树位置:"]

        for i, anc in enumerate(ancestor_chain):
            indent = "  " * (i + 1)
            role_tag = anc.role.value.upper() if hasattr(anc.role, 'value') else str(anc.role)
            state_str = anc.state.value if hasattr(anc.state, 'value') else str(anc.state)
            goal_preview = anc.goal[:80].replace("\n", " ") if anc.goal else ""
            marker = " ← 当前节点" if anc.node_id == node_id else ""
            lines.append(
                f"{indent}[{role_tag}] {anc.node_id} (depth={anc.depth}, {state_str}): "
                f"{goal_preview}{marker}"
            )

            # 如果这是当前节点的父节点，列出所有兄弟节点
            if i < len(ancestor_chain) - 1:
                next_id = ancestor_chain[i + 1].node_id
                siblings = [
                    r for r in self._node_registry.values()
                    if r.parent_id == anc.node_id and r.node_id != next_id
                ]
                for sib in siblings:
                    s_role = sib.role.value.upper() if hasattr(sib.role, 'value') else str(sib.role)
                    s_state = sib.state.value if hasattr(sib.state, 'value') else str(sib.state)
                    s_goal = sib.goal[:60].replace("\n", " ") if sib.goal else ""
                    sib_marker = " ← 当前节点" if sib.node_id == node_id else ""
                    lines.append(
                        f"{indent}  ├─ [{s_role}] {sib.node_id} ({s_state}): {s_goal}{sib_marker}"
                    )

        # 如果当前节点有子节点，也列出
        children = [
            r for r in self._node_registry.values()
            if r.parent_id == node_id
        ]
        if children:
            child_indent = "  " * (len(ancestor_chain) + 1)
            for ch in children:
                c_role = ch.role.value.upper() if hasattr(ch.role, 'value') else str(ch.role)
                c_state = ch.state.value if hasattr(ch.state, 'value') else str(ch.state)
                c_goal = ch.goal[:60].replace("\n", " ") if ch.goal else ""
                lines.append(
                    f"{child_indent}└─ [{c_role}] {ch.node_id} ({c_state}): {c_goal}"
                )

        return "\n".join(lines)

    # =========================================================================
    # 跨任务数据发现
    # =========================================================================

    def build_inventory_summary(self, max_entries: int = 30, max_preview: int = 100) -> str:
        """
        构建 task_wall 的人类可读摘要, 供新任务的 LLM 了解有哪些历史数据可用。

        输出格式:
        ```
        总线数据清单 (共 N 条):
          [1] branch_1:explain_dp:_output (87字): 动态规划是一种...
          [2] branch_2:create_questions:_item_0 (156字): 给定一个整数数组...
          ...
        ```

        Returns:
            格式化的清单文本, 或空字符串 (无数据时)
        """
        if not self._task_wall:
            return ""

        # 过滤掉元数据条目 (main_task, _manifest 等)
        data_keys = [
            k for k in self._task_wall.keys()
            if k != "main_task" and not k.endswith(":_manifest")
        ]
        if not data_keys:
            return ""

        lines = [f"总线历史数据清单 (共 {len(data_keys)} 条, 显示前 {min(len(data_keys), max_entries)} 条):"]

        for i, key in enumerate(data_keys[:max_entries]):
            entry = self._task_wall[key]
            # 提取可读的值预览
            if isinstance(entry, dict):
                value = entry.get("value", entry.get("result_summary", ""))
            else:
                value = entry
            preview = str(value)[:max_preview].replace("\n", " ")
            char_count = len(str(value))
            lines.append(f"  [{i+1}] {key} ({char_count}字): {preview}...")

        if len(data_keys) > max_entries:
            lines.append(f"  ... 还有 {len(data_keys) - max_entries} 条未显示")

        return "\n".join(lines)

    def build_metadata_only_summary(self, max_entries: int = 20) -> str:
        """
        构建 task_wall 的 **轻量元数据摘要** — 只包含 key + 字数 + 类型，
        不包含任何内容预览。

        用途: 让 LLM 知道总线上有哪些数据可用（通过 bus_query 工具读取），
        但不展示具体内容，避免误导 LLM 直接复用而非生成。

        输出格式:
        ```
        总线可用数据 (共 N 条, 可通过 bus_query 工具读取具体内容):
          - dp_explanation (762字, 类型: local_output)
          - dp_problems_collection (2133字, 类型: local_output)
          - _output (3511字, 类型: final_output)
        ```
        """
        if not self._task_wall:
            return ""

        # 过滤掉元数据和内部条目
        data_keys = [
            k for k in self._task_wall.keys()
            if k != "main_task"
            and not k.endswith(":_manifest")
            and not k.startswith("_archive:")
            and ":task_" not in k        # 跳过 task 定义 (task_task_1 等)
            and not k.endswith(":tasks")  # 跳过 task_list
        ]
        if not data_keys:
            return ""

        lines = [
            f"总线可用数据 (共 {len(data_keys)} 条, "
            f"可通过 bus_query 工具读取具体内容):"
        ]

        for i, key in enumerate(data_keys[-max_entries:]):
            entry = self._task_wall[key]
            if isinstance(entry, dict):
                value = entry.get("value", "")
                entry_type = entry.get("type", "unknown")
            else:
                value = entry
                entry_type = "unknown"

            char_count = len(str(value))
            # 简化 key: 去掉 node_id 前缀让输出更干净
            display_key = key.split(":", 1)[-1] if ":" in key else key
            lines.append(f"  - {display_key} ({char_count}字, 类型: {entry_type})")

        if len(data_keys) > max_entries:
            lines.append(f"  ... 还有 {len(data_keys) - max_entries} 条未显示")

        return "\n".join(lines)

    async def archive_task_data(self, task_label: str) -> int:
        """
        将当前 task_wall 中的所有数据归档到带任务标签的命名空间。

        例: archive_task_data("task_1") 会将
            "system_root:step.key" → "_archive:task_1:system_root:step.key"

        这样新任务可以通过 query_tasks("_archive:task_1:") 查找历史数据。

        Returns:
            归档的条目数
        """
        archived = 0
        entries_to_archive = {k: v for k, v in self._task_wall.items()
                              if not k.startswith("_archive:")}
        async with self._lock:
            for key, value in entries_to_archive.items():
                archive_key = f"_archive:{task_label}:{key}"
                if archive_key not in self._task_wall:
                    self._task_wall[archive_key] = value
                    archived += 1
            # ★ 归档后清除原始工作区数据，防止内存泄漏
            for key in entries_to_archive:
                self._task_wall.pop(key, None)
        self._logger.info(f"Archived {archived} entries under label '{task_label}'")
        return archived

    # =========================================================================
    # 状态持久化: 保存 / 加载 / 历史快照
    # =========================================================================

    async def save_state(
        self,
        snapshot_dir: str = DEFAULT_SNAPSHOT_DIR,
        label: str = "",
    ) -> str:
        """
        将当前 task_wall 持久化到磁盘 JSON 文件。

        Args:
            snapshot_dir: 快照存储目录 (相对于 cwd 或绝对路径)
            label: 可选标签 (如 "dp_tutorial"), 默认使用时间戳

        Returns:
            保存的文件路径
        """
        import json
        import os
        from datetime import datetime

        os.makedirs(snapshot_dir, exist_ok=True)

        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        safe_label = label.replace(" ", "_").replace("/", "_")[:50] if label else "auto"
        filename = f"bus_{safe_label}_{timestamp}.json"
        filepath = os.path.join(snapshot_dir, filename)

        # 构建可序列化的快照
        async with self._lock:
            snapshot = {
                "meta": {
                    "saved_at": datetime.now().isoformat(),
                    "label": label,
                    "total_entries": len(self._task_wall),
                    "version": "1.0",
                },
                "task_wall": {},
            }
            for key, value in self._task_wall.items():
                try:
                    # 确保值可 JSON 序列化
                    json.dumps(value)
                    snapshot["task_wall"][key] = value
                except (TypeError, ValueError):
                    snapshot["task_wall"][key] = {
                        "value": str(value),
                        "type": "serialization_fallback",
                    }

        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(snapshot, f, ensure_ascii=False, indent=2)

        self._logger.info(
            f"Bus state saved: {filepath} ({len(snapshot['task_wall'])} entries)"
        )
        return filepath

    async def load_state(
        self,
        filepath: str,
        merge: bool = True,
        prefix: str = "",
    ) -> int:
        """
        从磁盘 JSON 快照恢复 task_wall 数据。

        Args:
            filepath: 快照文件路径
            merge: True=合并到当前 task_wall, False=替换当前 task_wall
            prefix: 可选前缀, 加载的 key 会加上此前缀 (如 "history:")
                    以区分历史数据和当前数据

        Returns:
            加载的条目数
        """
        import json
        import os

        if not os.path.exists(filepath):
            self._logger.error(f"Snapshot file not found: {filepath}")
            return 0

        try:
            with open(filepath, "r", encoding="utf-8") as f:
                snapshot = json.load(f)
        except (json.JSONDecodeError, IOError) as e:
            self._logger.error(f"Failed to load snapshot: {e}")
            return 0

        task_wall_data = snapshot.get("task_wall", {})
        meta = snapshot.get("meta", {})
        loaded = 0

        async with self._lock:
            if not merge:
                self._task_wall.clear()

            for key, value in task_wall_data.items():
                target_key = f"{prefix}{key}" if prefix else key
                self._task_wall[target_key] = value
                loaded += 1

        self._logger.info(
            f"Bus state loaded from {filepath}: {loaded} entries "
            f"(label={meta.get('label', 'N/A')}, saved={meta.get('saved_at', 'N/A')}, "
            f"merge={merge}, prefix='{prefix}')"
        )
        return loaded

    def list_snapshots(self, snapshot_dir: str = DEFAULT_SNAPSHOT_DIR) -> List[Dict[str, Any]]:
        """
        列出所有可用的快照文件及其元信息。

        Returns:
            [{"filepath": ..., "label": ..., "saved_at": ..., "entries": ..., "size_kb": ...}, ...]
        """
        import json
        import os

        if not os.path.exists(snapshot_dir):
            return []

        snapshots = []
        for fname in sorted(os.listdir(snapshot_dir)):
            if not fname.endswith(".json") or not fname.startswith("bus_"):
                continue
            fpath = os.path.join(snapshot_dir, fname)
            info: Dict[str, Any] = {
                "filepath": fpath,
                "filename": fname,
                "size_kb": round(os.path.getsize(fpath) / 1024, 1),
            }
            # 尝试读取 meta 头
            try:
                with open(fpath, "r", encoding="utf-8") as f:
                    data = json.load(f)
                meta = data.get("meta", {})
                info["label"] = meta.get("label", "")
                info["saved_at"] = meta.get("saved_at", "")
                info["entries"] = meta.get("total_entries", len(data.get("task_wall", {})))
            except Exception:
                info["label"] = ""
                info["saved_at"] = ""
                info["entries"] = -1
            snapshots.append(info)

        return snapshots

    async def auto_save(self, snapshot_dir: str = DEFAULT_SNAPSHOT_DIR, label: str = "") -> Optional[str]:
        """
        自动保存（如果 task_wall 不为空且有实质数据）。
        用于在任务完成后自动持久化。

        Returns:
            保存的文件路径, 如果无数据则返回 None
        """
        # 过滤掉纯元数据条目
        data_keys = [
            k for k in self._task_wall.keys()
            if k != "main_task" and not k.endswith(":_manifest")
        ]
        if not data_keys:
            self._logger.debug("Auto-save skipped: no substantive data")
            return None
        return await self.save_state(snapshot_dir=snapshot_dir, label=label)

    def build_snapshot_summary(self, snapshot_dir: str = DEFAULT_SNAPSHOT_DIR) -> str:
        """
        构建可用快照的人类可读摘要, 供 LLM 了解有哪些历史会话数据可用。

        输出格式:
        ```
        可用历史快照 (共 N 个):
          [1] dp_tutorial (2026-03-20 14:30, 12条数据, 25.3KB)
          [2] code_review (2026-03-19 09:15, 8条数据, 12.1KB)
        ```
        """
        snapshots = self.list_snapshots(snapshot_dir)
        if not snapshots:
            return ""

        lines = [f"可用历史快照 (共 {len(snapshots)} 个):"]
        for i, snap in enumerate(snapshots):
            label = snap.get("label", "") or snap.get("filename", "")
            saved = snap.get("saved_at", "")[:16]  # 截取到分钟
            entries = snap.get("entries", "?")
            size = snap.get("size_kb", "?")
            lines.append(f"  [{i+1}] {label} ({saved}, {entries}条数据, {size}KB)")
            lines.append(f"       路径: {snap['filepath']}")

        return "\n".join(lines)