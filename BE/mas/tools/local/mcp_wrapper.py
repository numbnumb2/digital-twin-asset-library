"""mcp_wrapper — MCP 工具 → BaseTool 适配器

将 MCPToolClient 中的一个 MCP 工具包装为标准 BaseTool 接口，
使其可以像本地工具一样在 ReAct 循环中被调用。
"""
from __future__ import annotations

from typing import Any, Dict, TYPE_CHECKING
from mas.tools.base import BaseTool

if TYPE_CHECKING:
    from mas.tools.mcp_client import MCPToolClient


class MCPToolWrapper(BaseTool):
    """将一个 MCP 工具包装为 BaseTool"""

    def __init__(
        self,
        mcp_client: "MCPToolClient",
        tool_name: str,
        schema: Dict[str, Any] | None = None,
    ):
        self.tool_id = tool_name
        self.tool_name = tool_name
        self.description = (schema or {}).get("description", f"MCP tool: {tool_name}")
        super().__init__()
        self._mcp = mcp_client
        self._tool_name = tool_name
        self._schema = schema or {}

    async def execute(self, params: Dict[str, Any]) -> Any:
        self._logger.info(f"MCP tool call: {self._tool_name}({params})")
        result = await self._mcp.call_tool(self._tool_name, params)
        # 添加明确的来源标记和 status 字段，方便 ReAct 循环识别
        if isinstance(result, dict):
            result["_source"] = f"[MCP] {self._tool_name}"
            if "error" not in result:
                result["status"] = "ok"
        return result

    def get_schema(self) -> Dict[str, Any]:
        return {
            "tool_id": self.tool_id,
            "name": self.tool_name,
            "description": self.description,
            "parameters": self._schema.get("inputSchema", {}),
        }
