# // File path: mas/db/mas_models.py
from __future__ import annotations

from typing import Any, Dict, List, Optional

from sqlalchemy import String, Integer, JSON, ForeignKey, Float
from sqlalchemy.orm import Mapped, mapped_column

from mas.db.database import Base


class MemoRecord(Base):
    """
    长期记忆持久化记录表
    
    存储智能体在运行过程中沉淀下来的长期记忆。
    """
    __tablename__ = "mas_memo_record"

    source_node_id: Mapped[str] = mapped_column(String(36), comment="产生记忆的节点 ID")
    source_topic: Mapped[str] = mapped_column(String(100), comment="产生记忆的消息主题")
    summary: Mapped[str] = mapped_column(String(1000), comment="记忆摘要")
    raw_content: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, comment="原始记忆内容 (JSON)")
    tags: Mapped[List[str]] = mapped_column(JSON, default=list, comment="记忆标签列表 (JSON)")
    relevance_score: Mapped[float] = mapped_column(Float, default=0.0, comment="记忆相关性评分")


class MemoEntry(Base):
    """
    长期记忆沉淀表
    
    存储智能体在运行过程中沉淀下来的长期记忆。
    """
    __tablename__ = "mas_memo_entry"

    source_node_id: Mapped[str] = mapped_column(String(36), comment="产生记忆的节点 ID")
    topic: Mapped[str] = mapped_column(String(200), comment="记忆主题")
    summary: Mapped[str] = mapped_column(String(1000), comment="记忆摘要")
    raw_content: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, comment="原始记忆内容 (JSON)")
    tags: Mapped[List[str]] = mapped_column(JSON, default=list, comment="记忆标签列表 (JSON)")


class MasNodeInstance(Base):
    """
    节点派生树表
    
    记录 MAS 运行过程中动态产生的任务节点及其层级关系。
    """
    __tablename__ = "mas_node_instance"

    session_id: Mapped[str] = mapped_column(ForeignKey("llm_session.id"), nullable=False, comment="关联的 LLM 会话 ID")
    parent_node_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True, comment="父节点 ID (UUID)")
    role: Mapped[str] = mapped_column(String(50), comment="节点角色 (SYSTEM/BRANCH/LEAF)")
    state: Mapped[str] = mapped_column(String(50), default="RUNNING", comment="运行状态 (RUNNING/DONE/FAILED/PAUSED)")
    budget_used: Mapped[int] = mapped_column(Integer, default=0, comment="已消耗预算 (Token 或 积分)")


class MasBusAuditLog(Base):
    """
    总线审计表
    
    记录星型黑板模型中总线交换的所有消息。
    """
    __tablename__ = "mas_bus_audit_log"

    session_id: Mapped[Optional[str]] = mapped_column(ForeignKey("llm_session.id"), nullable=True, comment="关联的会话 ID")
    sender_id: Mapped[str] = mapped_column(String(100), comment="发送方标识符")
    topic: Mapped[str] = mapped_column(String(200), comment="消息主题")
    payload: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, comment="消息载荷 (JSON)")
