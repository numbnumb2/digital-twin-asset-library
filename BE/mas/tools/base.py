"""
mas.tools.base
===============
工具基类 + 自动发现工厂。

工具文件约定:
- 放置在 tools/local/ 目录下
- 每个文件导出一个或多个 BaseTool 子类
- 工厂自动扫描并注册所有发现的工具
"""

from __future__ import annotations

import abc
import asyncio
import importlib
import inspect
import logging
import pkgutil
from pathlib import Path
from typing import Any, Dict, Optional, Type

from mas.core.enums import ToolTier


class BaseTool(abc.ABC):
    """所有工具的抽象基类"""

    tool_id: str = "base_tool"
    tool_name: str = "Base Tool"
    tool_tier: ToolTier = ToolTier.LOCAL_LIGHT
    description: str = ""

    def __init__(self):
        self._logger = logging.getLogger(f"Tool.{self.tool_id}")
        self._is_initialized = False

    async def initialize(self) -> None:
        self._is_initialized = True

    async def cleanup(self) -> None:
        self._is_initialized = False

    @abc.abstractmethod
    async def execute(self, params: Dict[str, Any]) -> Any: ...

    def get_schema(self) -> Dict[str, Any]:
        return {"tool_id": self.tool_id, "name": self.tool_name,
                "description": self.description, "parameters": {}}


# =============================================================================
# 自动发现工厂
# =============================================================================

class LocalToolFactory:
    """
    局部工具工厂 — 自动扫描 tools/local/ 目录注册所有工具。

    工具文件约定:
    - 文件放在 mas/tools/local/ 下
    - 每个文件包含一个或多个 BaseTool 子类
    - 工厂自动发现并按 tool_id 注册
    """

    def __init__(self):
        self._logger = logging.getLogger("LocalToolFactory")
        self._tool_classes: Dict[str, Type[BaseTool]] = {}
        self._custom_classes: Dict[str, Type[BaseTool]] = {}
        self._discovered = False

    def discover(self) -> None:
        """扫描 tools/local/ 目录，注册所有 BaseTool 子类"""
        if self._discovered:
            return

        local_dir = Path(__file__).parent / "local"
        if not local_dir.exists():
            self._logger.warning(f"Tool directory not found: {local_dir}")
            self._discovered = True
            return

        for finder, module_name, _ in pkgutil.iter_modules([str(local_dir)]):
            if module_name.startswith("_"):
                continue
            try:
                mod = importlib.import_module(f"mas.tools.local.{module_name}")
                for name, obj in inspect.getmembers(mod, inspect.isclass):
                    if (issubclass(obj, BaseTool) and obj is not BaseTool
                            and hasattr(obj, "tool_id") and obj.tool_id != "base_tool"):
                        self._tool_classes[obj.tool_id] = obj
                        self._logger.debug(f"Discovered tool: {obj.tool_id} ({module_name}.{name})")
            except Exception as e:
                self._logger.error(f"Failed to load tool module {module_name}: {e}")

        self._discovered = True
        self._logger.info(f"Discovered {len(self._tool_classes)} local tools from {local_dir}")

    def register_tool_class(self, tool_id: str, cls: Type[BaseTool]) -> None:
        """手动注册自定义工具类"""
        self._custom_classes[tool_id] = cls

    async def create(self, tool_id: str, **kwargs: Any) -> Optional[BaseTool]:
        """懒加载创建工具实例"""
        self.discover()
        cls = self._custom_classes.get(tool_id) or self._tool_classes.get(tool_id)
        if cls is None:
            self._logger.error(f"Unknown tool: {tool_id}")
            return None
        tool = cls(**kwargs) if kwargs else cls()
        await tool.initialize()
        return tool

    async def create_and_execute(self, tool_id: str, params: Any, **init_kwargs: Any) -> Any:
        """创建、执行、销毁"""
        if isinstance(params, str):
            params = {"input": params}
        elif not isinstance(params, dict):
            params = {"input": str(params)} if params is not None else {}
        tool = await self.create(tool_id, **init_kwargs)
        if tool is None:
            return {"error": f"Tool not found: {tool_id}",
                    "available_tools": list(self.list_tools().keys())}
        try:
            return await tool.execute(params)
        except Exception as e:
            self._logger.error(f"Tool {tool_id} execute error: {e}")
            return {"error": str(e), "tool": tool_id}
        finally:
            await tool.cleanup()

    def list_tools(self) -> Dict[str, str]:
        """列出所有可用工具（自动发现 + 手动注册）"""
        self.discover()
        tools = {tid: cls.tool_name for tid, cls in self._tool_classes.items()}
        for tid, cls in self._custom_classes.items():
            tools[tid] = cls.tool_name
        return tools

    @staticmethod
    def list_available() -> Dict[str, str]:
        """静态列出（兼容旧接口）"""
        f = LocalToolFactory()
        return f.list_tools()