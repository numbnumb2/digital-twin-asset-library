"""
mas.memory.memo
================
历史沉淀器 —— 纯粹的旁路监听者。

职责:
- 抓取总线上带有里程碑意义的 BRANCH_RESULT 或系统错误
- 异步清洗并落盘至数据库
- 形成长期经验
- 当节点需要历史经验时，通过 Query_Memo_Tool 查询

关键设计:
- 不主动产生事件，只被动监听
- filter_receiver=False：监听所有相关 Topic
- 异步落盘，不阻塞主流程
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy import select, delete, desc, or_

from mas.core.enums import BusTopic
from mas.core.protocols import EventEnvelope, MemoEntry, _new_id, _now_ts
from mas.context.context_bus import ContextBus
from mas.db.database import db_manager
from mas.db.mas_models import MemoRecord


class MemoStore:
    """
    记忆存储后端 —— 基于 MySQL 数据库实现。
    """

    def __init__(self):
        self._logger = logging.getLogger("MemoStore")

    async def save(self, entry: MemoEntry) -> None:
        """持久化一条记忆到数据库"""
        async for session in db_manager.get_session():
            record = MemoRecord(
                id=entry.memo_id,
                source_node_id=entry.source_node_id,
                source_topic=entry.source_topic.value if hasattr(entry.source_topic, 'value') else str(entry.source_topic),
                summary=entry.summary,
                raw_content=entry.raw_content if isinstance(entry.raw_content, dict) else {"content": entry.raw_content},
                tags=entry.tags,
                relevance_score=entry.relevance_score
            )
            session.add(record)
            # 这里的 commit 由 get_session 装饰器/上下文管理器自动处理
            self._logger.debug(f"Saved memo to DB: {entry.memo_id} tags={entry.tags}")

    async def query(
        self,
        keywords: Optional[List[str]] = None,
        tags: Optional[List[str]] = None,
        limit: int = 10,
    ) -> List[MemoEntry]:
        """
        从数据库查询历史记忆。
        """
        async for session in db_manager.get_session():
            stmt = select(MemoRecord)
            
            # 标签过滤
            if tags:
                # SQLAlchemy JSON 字段包含过滤
                for tag in tags:
                    stmt = stmt.filter(MemoRecord.tags.contains(tag))

            # 关键词模糊匹配 (对 summary 进行匹配)
            if keywords:
                conditions = []
                for kw in keywords:
                    conditions.append(MemoRecord.summary.ilike(f"%{kw}%"))
                if conditions:
                    stmt = stmt.filter(or_(*conditions))

            # 按时间倒序排序
            stmt = stmt.order_by(desc(MemoRecord.created_at)).limit(limit)
            
            result = await session.execute(stmt)
            records = result.scalars().all()
            
            # 转换为 MemoEntry 对象返回
            memo_entries = []
            for r in records:
                try:
                    topic = BusTopic(r.source_topic)
                except (ValueError, KeyError):
                    # 容错处理：如果数据库里的主题不再合法，降级为系统日志主题
                    topic = BusTopic.SYSTEM_LOG
                
                memo_entries.append(
                    MemoEntry(
                        memo_id=r.id,
                        source_node_id=r.source_node_id,
                        source_topic=topic,
                        summary=r.summary,
                        raw_content=r.raw_content,
                        tags=r.tags,
                        created_at=r.created_at.timestamp(),
                        relevance_score=r.relevance_score
                    )
                )
            return memo_entries
        return []

    @property
    def count(self) -> int:
        # 由于是异步 DB，这里无法直接提供同步属性，建议改为异步方法或在外部处理
        # 为兼容性暂时返回 0，或者抛出异常提醒调用者
        self._logger.warning("MemoStore.count is deprecated for DB implementation, use count_async instead.")
        return 0

    async def count_async(self) -> int:
        """异步获取总数"""
        from sqlalchemy import func
        async for session in db_manager.get_session():
            stmt = select(func.count()).select_from(MemoRecord)
            result = await session.execute(stmt)
            return result.scalar() or 0
        return 0

    async def list_all_async(self, limit: int = 20) -> List[MemoEntry]:
        """返回最近的记忆条目"""
        return await self.query(limit=limit)

    def list_all(self, limit: int = 20) -> List[MemoEntry]:
        # 同步方法在异步 DB 环境下难以实现，建议调用者改为异步
        self._logger.warning("MemoStore.list_all is deprecated for DB implementation, use list_all_async instead.")
        return []

    async def clear_async(self) -> int:
        """清空所有记忆，返回被清除的数量"""
        async for session in db_manager.get_session():
            count = await self.count_async()
            await session.execute(delete(MemoRecord))
            return count
        return 0

    def clear(self) -> int:
        self._logger.warning("MemoStore.clear is deprecated for DB implementation, use clear_async instead.")
        return 0


class Memo:
    """
    Memo 主服务 —— 旁路监听 + 异步落盘。
    """

    MONITORED_TOPICS = {
        BusTopic.BRANCH_RESULT,
        BusTopic.BRANCH_FAILED,
        BusTopic.MEMO_MILESTONE,
    }

    def __init__(self, bus: ContextBus, store: Optional[MemoStore] = None):
        self._bus = bus
        self._store = store or MemoStore()
        self._logger = logging.getLogger("Memo")
        self._sub_id: Optional[str] = None
        self._processing_queue: asyncio.Queue = asyncio.Queue()
        self._worker_task: Optional[asyncio.Task] = None

    async def start(self) -> None:
        """启动 Memo 服务"""
        self._sub_id = self._bus.subscribe(
            subscriber_id="__memo__",
            topics=self.MONITORED_TOPICS,
            callback=self._on_event,
            filter_receiver=False,  # 监听所有，不过滤接收者
        )
        # 启动异步落盘 Worker
        self._worker_task = asyncio.create_task(self._flush_worker())
        self._logger.info("Memo service started")

    async def stop(self) -> None:
        """停止 Memo 服务"""
        if self._sub_id:
            self._bus.unsubscribe(self._sub_id)
        if self._worker_task:
            self._worker_task.cancel()
            try:
                await self._worker_task
            except asyncio.CancelledError:
                pass
        self._logger.info("Memo service stopped")

    async def query(
        self,
        keywords: Optional[List[str]] = None,
        tags: Optional[List[str]] = None,
        limit: int = 10,
    ) -> List[MemoEntry]:
        """外部查询接口（供 Query_Memo_Tool 使用）"""
        return await self._store.query(keywords=keywords, tags=tags, limit=limit)

    async def _on_event(self, envelope: EventEnvelope) -> None:
        """收到事件，放入处理队列"""
        await self._processing_queue.put(envelope)

    async def _flush_worker(self) -> None:
        """异步落盘 Worker —— 从队列取出事件，清洗后存储"""
        while True:
            try:
                envelope = await asyncio.wait_for(
                    self._processing_queue.get(), timeout=5.0
                )
                await self._process_event(envelope)
            except asyncio.TimeoutError:
                continue
            except asyncio.CancelledError:
                # 处理完队列中剩余的
                while not self._processing_queue.empty():
                    envelope = self._processing_queue.get_nowait()
                    await self._process_event(envelope)
                break

    async def _process_event(self, envelope: EventEnvelope) -> None:
        """清洗事件并落盘"""
        payload = envelope.payload or {}

        # 提取摘要
        if envelope.topic == BusTopic.BRANCH_RESULT:
            summary = f"Branch {payload.get('node_id', '?')} succeeded"
            tags = ["result", "success"]
        elif envelope.topic == BusTopic.BRANCH_FAILED:
            summary = f"Branch {payload.get('node_id', '?')} failed: {payload.get('error', '?')}"
            tags = ["result", "failure", "error"]
        elif envelope.topic == BusTopic.MEMO_MILESTONE:
            summary = f"Milestone from {payload.get('node_id', '?')}: {payload.get('goal', '?')}"
            tags = ["milestone"]
        else:
            summary = f"Event: {envelope.topic.value}"
            tags = [envelope.topic.value]

        entry = MemoEntry(
            source_node_id=envelope.sender_id,
            source_topic=envelope.topic,
            summary=summary,
            raw_content=payload,
            tags=tags,
        )

        await self._store.save(entry)
        self._logger.debug(f"Archived: {summary[:80]}")