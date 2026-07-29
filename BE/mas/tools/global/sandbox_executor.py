"""sandbox_executor — 沙盒代码执行器"""
from __future__ import annotations
import asyncio
from typing import Any, Dict
from mas.tools.global_tools import GlobalToolService
from mas.context.context_bus import ContextBus

class SandboxExecutor(GlobalToolService):
    tool_id = "sandbox_executor"
    tool_name = "Sandbox Code Executor"
    requires_approval = True
    def __init__(self, bus: ContextBus):
        super().__init__(bus); self._session_state: Dict[str, Any] = {}
    async def execute(self, params: Dict[str, Any]) -> Any:
        code = params.get("code", ""); session_id = params.get("session_id", "default")
        self._logger.info(f"Executing code in session {session_id}")
        return {"stdout": f"[Executed: {code[:100]}]", "stderr": "", "session_id": session_id}
