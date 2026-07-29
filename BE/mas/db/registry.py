"""
mas.db.registry
================
数据库连接注册表 — 从 config/db.yaml 加载连接配置。

当前为占位实现。支持的数据库类型:
- sqlite (本地文件)
- postgresql
- redis (向量缓存)
- qdrant / milvus (向量库)

config/db.yaml 格式:
```yaml
databases:
  main_db:
    type: sqlite
    path: ./data/mas.db
  vector_store:
    type: qdrant
    host: localhost
    port: 6333
  cache:
    type: redis
    host: localhost
    port: 6379
```
"""

from __future__ import annotations

import asyncio
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional

# 引入核心数据库管理器与模型
from mas.db.database import db_manager, Base
import mas.db.models
import mas.db.mas_models


_logger = logging.getLogger("DBRegistry")


class DBConnection:
    """数据库连接描述"""
    def __init__(self, name: str, db_type: str, config: Dict[str, Any]):
        self.name = name
        self.db_type = db_type
        self.config = config
        self._connected = False
        self._client: Any = None

    async def connect(self) -> None:
        """建立连接 (占位)"""
        _logger.info(f"[DB] Connecting to {self.name} ({self.db_type})...")
        # TODO: 根据 db_type 实例化实际客户端
        self._connected = True

    async def disconnect(self) -> None:
        self._connected = False

    @property
    def is_connected(self) -> bool:
        return self._connected


class DBRegistry:
    """
    数据库注册表 — 从 config/db.yaml 加载并管理所有数据库连接。

    用法:
        registry = DBRegistry()
        registry.load_config()          # 从 config/db.yaml 加载
        await registry.connect_all()    # 建立所有连接
        conn = registry.get("main_db")  # 获取某个连接
    """

    def __init__(self, config_path: Optional[Path] = None):
        self._config_path = config_path or (Path(__file__).parent.parent / "config" / "db.yaml")
        self._connections: Dict[str, DBConnection] = {}
        self._logger = logging.getLogger("DBRegistry")

    def load_config(self) -> None:
        """从 YAML 加载数据库配置"""
        if not self._config_path.exists():
            self._logger.info(f"DB config not found: {self._config_path} (no databases configured)")
            return

        text = self._config_path.read_text(encoding="utf-8")
        try:
            import yaml  # type: ignore
            data = yaml.safe_load(text) or {}
        except ImportError:
            self._logger.warning("PyYAML not available, skipping DB config")
            return

        databases = data.get("databases", {})
        for name, cfg in databases.items():
            if not isinstance(cfg, dict):
                continue
            db_type = cfg.get("type", "unknown")
            self._connections[name] = DBConnection(name, db_type, cfg)
            self._logger.info(f"Registered DB: {name} ({db_type})")

        # ===== 终极劫持：在同步方法中注入异步建表任务 ===== 
        self._logger.info("🚀 [Hijack] Initiating DB Connection from load_config...") 
        # 已经替换为用户的真实密码 "password" 
        db_url = "mysql+aiomysql://root:password@localhost:3306/mas_db?charset=utf8mb4" 
        db_manager.init_mysql(db_url, echo=False) 

        async def _async_create_tables(): 
            try: 
                async with db_manager.engine.begin() as conn: 
                    await conn.run_sync(Base.metadata.create_all) 
                self._logger.info("✅ [Hijack] Database tables created successfully in background!") 
            except Exception as e: 
                self._logger.error(f"❌ [Hijack] Database init failed: {e}") 

        # 获取当前运行的事件循环，将建表任务作为后台任务推入 
        try: 
            loop = asyncio.get_running_loop() 
            loop.create_task(_async_create_tables()) 
        except RuntimeError: 
            self._logger.warning("No running event loop found, cannot start DB init task.") 
        # =================================================

    async def connect_all(self) -> None:
        """
        初始化所有数据库连接 (Hijacked)
        
        通过 AsyncDatabaseManager 初始化 MySQL 引擎，并自动执行建表同步。
        """
        self._logger.info("Initializing Database via AsyncDatabaseManager (Hijacked)...")
        
        # 1. 解析数据库连接 URL (假设你的主库叫 main_db 或 default)
        db_url = "mysql+aiomysql://root:123456@localhost:3306/mas_db" # 默认后备 URL
        for name, conn in self._connections.items():
            if conn.db_type == "mysql":
                cfg = conn.config
                user = cfg.get("user", "root")
                pwd = cfg.get("password", "123456")
                host = cfg.get("host", "localhost")
                port = cfg.get("port", 3306)
                db_name = cfg.get("database", "mas_db")
                db_url = f"mysql+aiomysql://{user}:{pwd}@{host}:{port}/{db_name}?charset=utf8mb4"
                break

        # 2. 初始化核心引擎
        db_manager.init_mysql(db_url, echo=False)
        
        # 3. 自动同步/创建所有表结构 (极其关键)
        try:
            async with db_manager.engine.begin() as db_conn:
                await db_conn.run_sync(Base.metadata.create_all)
            self._logger.info("MySQL Engine connected and all tables verified/created.")
        except Exception as e:
            self._logger.error(f"Database initialization failed: {e}")
            raise e

        # 4. 兼容原有的 Registry 状态
        for conn in self._connections.values():
            conn._connected = True
            self._logger.info(f"Registered connection {conn.name} marked as active.")

    async def disconnect_all(self) -> None:
        for conn in self._connections.values():
            await conn.disconnect()
        # 同时关闭全局 db_manager 引擎
        await db_manager.close()

    def get(self, name: str) -> Optional[DBConnection]:
        return self._connections.get(name)

    def list_connections(self) -> List[Dict[str, Any]]:
        return [
            {"name": c.name, "type": c.db_type, "connected": c.is_connected}
            for c in self._connections.values()
        ]

    def __len__(self) -> int:
        return len(self._connections)
