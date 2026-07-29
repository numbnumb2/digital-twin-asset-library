# // File path: mas/db/database.py
from __future__ import annotations

import datetime
import uuid
from typing import AsyncGenerator

from sqlalchemy import String, DateTime, func
from sqlalchemy.ext.asyncio import (
    AsyncAttrs,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(AsyncAttrs, DeclarativeBase):
    """
    SQLAlchemy ORM 基类
    
    包含所有模型的通用主键、创建时间和更新时间。
    """
    
    # 所有表默认使用 UUID (String(36)) 作为主键
    id: Mapped[str] = mapped_column(
        String(36), 
        primary_key=True, 
        default=lambda: str(uuid.uuid4()),
        comment="唯一标识符 (UUID)"
    )
    
    # 自动管理创建时间
    created_at: Mapped[datetime.datetime] = mapped_column(
        DateTime, 
        insert_default=func.now(),
        comment="创建时间"
    )
    
    # 自动管理更新时间
    updated_at: Mapped[datetime.datetime] = mapped_column(
        DateTime, 
        insert_default=func.now(),
        onupdate=func.now(),
        comment="最后更新时间"
    )


class AsyncDatabaseManager:
    """
    异步数据库管理器
    
    负责初始化异步引擎、管理会话工厂并提供异步会话生成器。
    """
    
    def __init__(self):
        self.engine = None
        self.session_factory = None

    def init_mysql(self, db_url: str, echo: bool = False):
        """
        初始化 MySQL 异步引擎
        
        Args:
            db_url (str): 数据库连接字符串，例如 'mysql+aiomysql://user:password@host:port/dbname'
            echo (bool): 是否打印 SQL 语句日志
        """
        self.engine = create_async_engine(
            db_url,
            echo=echo,
            pool_pre_ping=True,
            future=True
        )
        self.session_factory = async_sessionmaker(
            bind=self.engine,
            class_=AsyncSession,
            expire_on_commit=False,
            autoflush=False
        )

    async def get_session(self) -> AsyncGenerator[AsyncSession, None]:
        """
        获取异步会话的生成器
        
        Yields:
            AsyncSession: 异步数据库会话
        """
        if self.session_factory is None:
            raise RuntimeError("DatabaseManager has not been initialized. Call init_mysql first.")
            
        async with self.session_factory() as session:
            try:
                yield session
                await session.commit()
            except Exception:
                await session.rollback()
                raise
            finally:
                await session.close()

    async def close(self):
        """关闭数据库引擎"""
        if self.engine:
            await self.engine.dispose()


# 全局数据库管理器单例
db_manager = AsyncDatabaseManager()
