"""
mas.tools.global_tools
=======================
全局 MCP_Tools — 自动发现 tools/global/ 目录。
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

from mas.core.enums import BusTopic, ToolTier
from mas.core.protocols import EventEnvelope
from mas.context.context_bus import ContextBus


class GlobalToolService(abc.ABC):
    """全局工具服务基类"""
    tool_id: str = "global_tool"
    tool_name: str = "Global Tool"
    tool_tier: ToolTier = ToolTier.GLOBAL_HEAVY
    requires_approval: bool = False

    def __init__(self, bus: ContextBus):
        self._bus = bus
        self._logger = logging.getLogger(f"GlobalTool.{self.tool_id}")
        self._sub_id: Optional[str] = None
        self._running = False

    async def start(self) -> None:
        self._sub_id = self._bus.subscribe(
            subscriber_id=f"__global_tool__{self.tool_id}",
            topics={BusTopic.TOOL_REQ}, callback=self._on_tool_request, filter_receiver=False,
        )
        self._running = True
        self._logger.info(f"Global tool service started: {self.tool_id}")

    async def stop(self) -> None:
        if self._sub_id: self._bus.unsubscribe(self._sub_id)
        self._running = False

    async def _on_tool_request(self, envelope: EventEnvelope) -> None:
        payload = envelope.payload or {}
        if payload.get("tool") != self.tool_id: return
        try:
            result = await self.execute(payload.get("params", {}))
        except Exception as e:
            result = {"error": str(e), "tool": self.tool_id}
        resp = envelope.make_response(
            resp_topic=BusTopic.TOOL_RESP, sender_id=f"__tool__{self.tool_id}",
            payload=result,
        )
        await self._bus.publish(resp)

    @abc.abstractmethod
    async def execute(self, params: Dict[str, Any]) -> Any: ...


class GlobalToolManager:
    """管理所有全局工具服务 — 支持自动发现 tools/global/ 目录"""

    def __init__(self, bus: ContextBus):
        self._bus = bus
        self._services: Dict[str, GlobalToolService] = {}
        self._logger = logging.getLogger("GlobalToolManager")

    def register(self, service: GlobalToolService) -> None:
        self._services[service.tool_id] = service

    def discover_and_register(self) -> None:
        """扫描 tools/global/ 目录, 自动实例化并注册"""
        global_dir = Path(__file__).parent / "global"
        if not global_dir.exists(): return

        for finder, module_name, _ in pkgutil.iter_modules([str(global_dir)]):
            if module_name.startswith("_"): continue
            try:
                mod = importlib.import_module(f"mas.tools.global.{module_name}")
                for name, obj in inspect.getmembers(mod, inspect.isclass):
                    if (issubclass(obj, GlobalToolService) and obj is not GlobalToolService
                            and hasattr(obj, "tool_id") and obj.tool_id != "global_tool"):
                        if obj.tool_id not in self._services:
                            svc = obj(self._bus)
                            self._services[svc.tool_id] = svc
                            self._logger.debug(f"Discovered global tool: {svc.tool_id}")
            except Exception as e:
                self._logger.error(f"Failed to load global tool {module_name}: {e}")
        self._logger.info(f"Discovered {len(self._services)} global tools")

    async def start_all(self) -> None:
        for svc in self._services.values(): await svc.start()
        self._logger.info(f"Started {len(self._services)} global tool services")

    async def stop_all(self) -> None:
        for svc in self._services.values(): await svc.stop()

    def get_service(self, tool_id: str) -> Optional[GlobalToolService]:
        return self._services.get(tool_id)

    def list_services(self) -> Dict[str, str]:
        return {tid: svc.tool_name for tid, svc in self._services.items()}

    async def unregister(self, tool_id: str) -> bool:
        svc = self._services.get(tool_id)
        if svc is None: return False
        await svc.stop(); del self._services[tool_id]; return True

    def list_detail(self) -> list[Dict[str, Any]]:
        return [{"tool_id": svc.tool_id, "name": svc.tool_name, "tier": svc.tool_tier.value,
                 "approval": svc.requires_approval, "running": svc._running}
                for svc in self._services.values()]
