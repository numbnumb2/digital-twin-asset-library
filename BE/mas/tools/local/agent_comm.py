"""agent_comm — 智能体通信工具 (Agent-to-Agent Communication)

向外部智能体服务发送 HTTP 请求并接收响应。
支持与 Unity 数字孪生基座等远程智能体交互。
"""
from __future__ import annotations
from typing import Any, Dict
from mas.tools.base import BaseTool


class AgentCommTool(BaseTool):
    tool_id = "agent_comm"
    tool_name = "Agent Communication"
    description = (
        "向外部智能体服务发送请求并接收结果。"
        "Args: {url: 目标服务地址, payload: JSON请求体(dict), method: 'POST'|'GET', "
        "timeout: 超时秒数(默认60), headers: 额外请求头(dict)}. "
        "适用于: 与 Unity 数字孪生基座通信、调用远程智能体 API 等。"
    )

    async def execute(self, params: Dict[str, Any]) -> Any:
        url = params.get("url", "")
        if not url:
            return {"error": "缺少 url 参数。请提供目标智能体服务的完整 URL。"}

        method = str(params.get("method", "POST")).upper()
        payload = params.get("payload", params.get("data", params.get("body", {})))
        timeout = int(params.get("timeout", 60))
        extra_headers = params.get("headers", {})

        # 构建请求头
        headers = {
            "Content-Type": "application/json",
            "User-Agent": "MAS-AgentComm/1.0",
        }
        if isinstance(extra_headers, dict):
            headers.update(extra_headers)

        self._logger.info(f"AgentComm {method} → {url}")
        if payload:
            self._logger.info(f"  Payload keys: {list(payload.keys()) if isinstance(payload, dict) else '(non-dict)'}")

        try:
            import httpx

            async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
                if method == "GET":
                    resp = await client.get(url, headers=headers, params=payload if isinstance(payload, dict) else None)
                else:
                    resp = await client.post(url, json=payload, headers=headers)

                status_code = resp.status_code

                # 尝试解析 JSON 响应
                response_data = None
                try:
                    response_data = resp.json()
                except Exception:
                    response_data = resp.text[:5000]

                if 200 <= status_code < 300:
                    self._logger.info(f"AgentComm 成功: {status_code}")
                    return {
                        "status": "ok",
                        "status_code": status_code,
                        "response": response_data,
                    }
                else:
                    self._logger.warning(f"AgentComm 失败: {status_code}")
                    return {
                        "error": f"HTTP {status_code}",
                        "status_code": status_code,
                        "response": response_data,
                    }

        except Exception as e:
            self._logger.error(f"AgentComm 请求异常: {e}")
            return {
                "error": f"通信失败: {str(e)}",
                "url": url,
                "hint": "请检查目标服务是否启动、URL是否正确、网络是否可达。",
            }

    def get_schema(self) -> dict:
        return {
            "name": self.tool_id,
            "description": "向外部智能体服务发送 HTTP 请求",
            "parameters": {
                "type": "object",
                "properties": {
                    "url": {"type": "string", "description": "服务地址 URL"},
                    "method": {"type": "string", "default": "POST"},
                    "payload": {"type": "object", "description": "JSON 格式的请求数据（如instruction, scene_id等）"}
                },
                "required": ["url", "payload"]
            }
        }
