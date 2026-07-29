# // File path: mas/db/repository.py
from __future__ import annotations

from typing import List, Optional, Any, Dict
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from mas.db.models import (
    AssetDictionary, 
    TwinCommandQueue, 
    LlmSession, 
    LlmChatHistory
)
from mas.db.mas_models import (
    MemoEntry, 
    MasNodeInstance, 
    MasBusAuditLog
)


class AssetRepository:
    """
    资产仓库类
    
    提供针对数字孪生资产及其交互指令的底层 CRUD 操作，供 MAS 智能体直接调用。
    """

    @staticmethod
    async def get_asset_by_name(session: AsyncSession, asset_name: str) -> Optional[AssetDictionary]:
        """
        根据资产名称查询资产详细信息
        
        常用于 Agent 了解特定资产的 ports_schema 和 parameters_schema 以进行交互。
        
        Args:
            session (AsyncSession): 数据库异步会话
            asset_name (str): 资产名称
            
        Returns:
            Optional[AssetDictionary]: 资产模型实例或 None
        """
        stmt = select(AssetDictionary).where(
            AssetDictionary.asset_name == asset_name,
            AssetDictionary.is_deleted == False
        )
        result = await session.execute(stmt)
        return result.scalar_one_or_none()

    @staticmethod
    async def get_all_assets(session: AsyncSession, limit: int = 100) -> List[AssetDictionary]:
        """
        获取系统内已注册的未删除资产列表
        
        Args:
            session (AsyncSession): 数据库异步会话
            limit (int): 返回记录的数量限制
            
        Returns:
            List[AssetDictionary]: 资产模型实例列表
        """
        stmt = select(AssetDictionary).where(
            AssetDictionary.is_deleted == False
        ).limit(limit)
        result = await session.execute(stmt)
        return list(result.scalars().all())

    @staticmethod
    async def log_command(
        session: AsyncSession, 
        instance_id: str, 
        command_type: str, 
        payload: Dict[str, Any]
    ) -> TwinCommandQueue:
        """
        记录 Agent 下发的控制指令到命令队列
        
        Args:
            session (AsyncSession): 数据库异步会话
            instance_id (str): 目标孪生实例 ID
            command_type (str): 指令类型
            payload (Dict[str, Any]): 指令载荷数据
            
        Returns:
            TwinCommandQueue: 新创建的命令记录实例
        """
        new_command = TwinCommandQueue(
            instance_id=instance_id,
            command_type=command_type,
            payload=payload,
            status="PENDING"
        )
        session.add(new_command)
        return new_command


class MasRepository:
    """
    MAS 运行时仓库类
    
    提供针对记忆、节点实例和总线审计日志的操作。
    """

    @staticmethod
    async def create_node_instance(
        session: AsyncSession,
        session_id: str,
        role: str,
        parent_node_id: Optional[str] = None
    ) -> MasNodeInstance:
        """创建新的任务节点实例"""
        node = MasNodeInstance(
            session_id=session_id,
            role=role,
            parent_node_id=parent_node_id,
            state="RUNNING"
        )
        session.add(node)
        return node

    @staticmethod
    async def update_node_state(
        session: AsyncSession,
        node_id: str,
        state: str,
        budget_inc: int = 0
    ) -> None:
        """更新节点运行状态及预算消耗"""
        stmt = (
            update(MasNodeInstance)
            .where(MasNodeInstance.id == node_id)
            .values(
                state=state,
                budget_used=MasNodeInstance.budget_used + budget_inc
            )
        )
        await session.execute(stmt)

    @staticmethod
    async def add_memo_entry(
        session: AsyncSession,
        source_node_id: str,
        topic: str,
        summary: str,
        raw_content: Dict[str, Any],
        tags: List[str] = None
    ) -> MemoEntry:
        """添加长期记忆沉淀记录"""
        memo = MemoEntry(
            source_node_id=source_node_id,
            topic=topic,
            summary=summary,
            raw_content=raw_content,
            tags=tags or []
        )
        session.add(memo)
        return memo

    @staticmethod
    async def log_bus_message(
        session: AsyncSession,
        sender_id: str,
        topic: str,
        payload: Dict[str, Any],
        session_id: Optional[str] = None
    ) -> MasBusAuditLog:
        """记录总线审计日志"""
        log = MasBusAuditLog(
            sender_id=sender_id,
            topic=topic,
            payload=payload,
            session_id=session_id
        )
        session.add(log)
        return log


class SessionRepository:
    """
    会话仓库类
    
    提供针对 LLM 会话及对话历史的操作。
    """

    @staticmethod
    async def get_session(session: AsyncSession, session_id: str) -> Optional[LlmSession]:
        """获取特定会话详情"""
        stmt = select(LlmSession).where(LlmSession.id == session_id, LlmSession.is_deleted == False)
        result = await session.execute(stmt)
        return result.scalar_one_or_none()

    @staticmethod
    async def add_chat_history(
        session: AsyncSession,
        session_id: str,
        role: str,
        content: str
    ) -> LlmChatHistory:
        """添加对话历史记录"""
        history = LlmChatHistory(
            session_id=session_id,
            role=role,
            content=content
        )
        session.add(history)
        return history

    @staticmethod
    async def get_chat_history(
        session: AsyncSession,
        session_id: str,
        limit: int = 20
    ) -> List[LlmChatHistory]:
        """获取指定会话的最近对话历史"""
        stmt = (
            select(LlmChatHistory)
            .where(LlmChatHistory.session_id == session_id)
            .order_by(LlmChatHistory.created_at.desc())
            .limit(limit)
        )
        result = await session.execute(stmt)
        return list(result.scalars().all())
