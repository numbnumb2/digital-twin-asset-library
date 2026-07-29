"""
mas.tools.mcp_client
=====================
MCP (Model Context Protocol) 工具客户端。

基于官方 MCP Python SDK (pip install "mcp[cli]")，
通过 stdio transport 连接 MCP 服务器，调用 MCP 协议定义的工具。

使用示例:
    client = MCPToolClient()
    await client.connect("npx @anthropic/mcp-server-filesystem", ["read_file", "write_file"])
    result = await client.call_tool("read_file", {"path": "/tmp/x.txt"})
    await client.disconnect()
"""

from __future__ import annotations

import asyncio
import logging
import shlex
from typing import Any, Dict, List, Optional


_logger = logging.getLogger("MCPToolClient")


# =====================================================================
# 动态导入: 只有装了 mcp 包才能用
# =====================================================================

_MCP_AVAILABLE = False
try:
    from mcp import ClientSession, StdioServerParameters
    from mcp.client.stdio import stdio_client
    _MCP_AVAILABLE = True
except ImportError:
    _logger.info("MCP SDK 未安装 (pip install 'mcp[cli]')，MCP 工具不可用")


class MCPToolClient:
    """
    MCP 工具客户端 — 通过 stdio transport 连接 MCP 服务器。

    当 Skill YAML 中定义了 mcp_tools 时，AgentNode 会使用此客户端
    连接指定的 MCP 服务器并调用工具。

    mcp_tools YAML 格式:
        mcp_tools:
          - server: "npx @anthropic/mcp-server-filesystem"
            tools: [read_file, write_file, list_directory]
          - server: "python -m my_mcp_server"
            tools: [custom_tool_a, custom_tool_b]
    """

    def __init__(self):
        self._connections: Dict[str, Dict[str, Any]] = {}  # server_cmd → {session, context, ...}
        self._tool_to_server: Dict[str, str] = {}  # tool_name → server_cmd
        self._tool_schemas: Dict[str, Dict] = {}  # tool_name → schema
        self._connected = False

    async def connect(self, server_command: str, tool_names: Optional[List[str]] = None) -> None:
        """
        连接到 MCP 服务器。

        Args:
            server_command: 启动 MCP 服务器的命令 (如 "npx @anthropic/mcp-server-filesystem")
            tool_names: 该服务器提供的工具名列表 (用于路由)
        """
        if not _MCP_AVAILABLE:
            raise ImportError(
                "MCP SDK 未安装。请运行: pip install 'mcp[cli]'\n"
                "安装后即可连接 MCP 服务器。"
            )

        if server_command in self._connections:
            _logger.debug(f"已连接到 {server_command}，跳过")
            return

        _logger.info(f"正在连接 MCP 服务器: {server_command}")

        try:
            # 解析命令
            parts = shlex.split(server_command)
            server_params = StdioServerParameters(
                command=parts[0],
                args=parts[1:] if len(parts) > 1 else [],
            )

            # 使用 stdio_client 连接
            read_stream, write_stream = await self._start_stdio(server_params)

            session = ClientSession(read_stream, write_stream)
            await session.initialize()

            # 发现工具
            tools_result = await session.list_tools()
            discovered_tools = {t.name: t for t in tools_result.tools}

            _logger.info(f"MCP 服务器 [{server_command}] 提供 {len(discovered_tools)} 个工具: {list(discovered_tools.keys())}")

            # 注册映射
            self._connections[server_command] = {
                "session": session,
                "tools": discovered_tools,
            }

            # 如果指定了 tool_names，只注册这些工具；否则注册所有
            register_names = tool_names if tool_names else list(discovered_tools.keys())
            for name in register_names:
                if name in discovered_tools:
                    self._tool_to_server[name] = server_command
                    tool = discovered_tools[name]
                    self._tool_schemas[name] = {
                        "name": tool.name,
                        "description": getattr(tool, "description", ""),
                        "inputSchema": getattr(tool, "inputSchema", {}),
                    }
                else:
                    _logger.warning(f"工具 [{name}] 在 MCP 服务器中未找到，跳过")

            self._connected = True

        except Exception as e:
            _logger.error(f"MCP 服务器连接失败 [{server_command}]: {e}")
            raise

    async def _start_stdio(self, server_params: "StdioServerParameters"):
        """启动 stdio MCP 连接"""
        from mcp.client.stdio import stdio_client as _stdio_client
        # stdio_client 返回一个 async context manager
        # 我们需要持久化这个连接，所以手动管理生命周期
        ctx = _stdio_client(server_params)
        transport = await ctx.__aenter__()
        # 保存 context 以便后续 disconnect
        self._connections.setdefault(f"_ctx_{server_params.command}", ctx)
        return transport

    async def call_tool(self, tool_name: str, params: Dict[str, Any]) -> Dict[str, Any]:
        """
        调用 MCP 工具。

        Args:
            tool_name: 工具名 (如 "read_file")
            params: 工具参数

        Returns:
            工具执行结果 dict
        """
        if tool_name not in self._tool_to_server:
            return {"error": f"MCP 工具 [{tool_name}] 未注册。可用工具: {list(self._tool_to_server.keys())}"}

        server_cmd = self._tool_to_server[tool_name]
        conn = self._connections.get(server_cmd)
        if not conn:
            return {"error": f"MCP 服务器 [{server_cmd}] 未连接"}

        session: ClientSession = conn["session"]
        try:
            _logger.debug(f"调用 MCP 工具: {tool_name}({params})")
            result = await asyncio.wait_for(
                session.call_tool(tool_name, params),
                timeout=30.0,
            )
            # 解析 MCP 结果
            if hasattr(result, "content") and result.content:
                # MCP 返回 content 列表，提取文本
                texts = []
                for block in result.content:
                    if hasattr(block, "text"):
                        texts.append(block.text)
                    elif hasattr(block, "data"):
                        texts.append(str(block.data))
                return {"result": "\n".join(texts), "tool": tool_name}
            return {"result": str(result), "tool": tool_name}

        except asyncio.TimeoutError:
            return {"error": f"MCP 工具 [{tool_name}] 执行超时 (30s)"}
        except Exception as e:
            return {"error": f"MCP 工具 [{tool_name}] 执行失败: {e}"}

    async def list_tools(self) -> List[Dict[str, Any]]:
        """列出所有已注册的 MCP 工具及其 schema。"""
        return [
            self._tool_schemas[name]
            for name in self._tool_to_server
            if name in self._tool_schemas
        ]

    async def disconnect(self) -> None:
        """断开所有 MCP 服务器连接。"""
        for key, conn in list(self._connections.items()):
            if key.startswith("_ctx_"):
                try:
                    await conn.__aexit__(None, None, None)
                except Exception as e:
                    _logger.warning(f"MCP context 清理失败: {e}")
            elif isinstance(conn, dict) and "session" in conn:
                try:
                    # ClientSession 没有 close 方法，由 context manager 管理
                    pass
                except Exception:
                    pass
        self._connections.clear()
        self._tool_to_server.clear()
        self._tool_schemas.clear()
        self._connected = False
        _logger.info("所有 MCP 连接已断开")

    @property
    def is_connected(self) -> bool:
        return self._connected

    def get_available_tools(self) -> Dict[str, str]:
        """返回 {tool_name: server_cmd} 映射"""
        return dict(self._tool_to_server)

    def has_tool(self, tool_name: str) -> bool:
        """检查某个工具是否可用"""
        return tool_name in self._tool_to_server

    def describe_for_prompt(self) -> str:
        """生成 MCP 工具描述，供注入到 LLM Prompt 中。"""
        if not self._tool_schemas:
            return ""
        lines = ["[MCP 外部工具] (通过 MCP 协议连接):"]
        for name, schema in self._tool_schemas.items():
            desc = schema.get("description", "无描述")
            lines.append(f"  - {name}: {desc}")
            lines.append(f'    调用格式: [TOOL_CALL]: {{"tool": "{name}", "params": {{...}}}}')
        return "\n".join(lines)

