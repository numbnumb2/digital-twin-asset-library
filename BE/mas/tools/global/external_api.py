"""external_api — 第三方 API 网关"""
from __future__ import annotations
from typing import Any, Dict
from mas.tools.global_tools import GlobalToolService
from mas.context.context_bus import ContextBus

class ExternalAPIGateway(GlobalToolService):
    tool_id = "external_api"
    tool_name = "External API Gateway"
    requires_approval = True
    async def execute(self, params: Dict[str, Any]) -> Any:
        api_name = params.get("api", "")
        self._logger.info(f"Calling external API: {api_name}")
        return {"api": api_name, "response": f"[API response from {api_name}]"}
