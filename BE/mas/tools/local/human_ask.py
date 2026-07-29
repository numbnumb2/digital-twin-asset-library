"""human_ask — 人类协助系统级工具

供 Agent 在 ReAct 执行阶段请求人类输入:
- 当信息不足时，向用户提问
- 当需要人类决策时，展示选项
- 用户回答后，工具返回回答内容

机制: 发布 HUMAN_HELP_REQ 到 ContextBus，然后阻塞等待回传 HUMAN_HELP_RESP。
"""
from __future__ import annotations

import asyncio
import uuid
from typing import Any, Dict, Optional
from mas.tools.base import BaseTool
from mas.core.enums import BusTopic
from mas.core.protocols import EventEnvelope, HumanHelpRequest, HumanHelpResponse
from mas.context.context_bus import ContextBus

class HumanAskTool(BaseTool):
    """系统级工具: 请求人类协助（ContextBus 版）"""

    tool_id = "human_ask"
    tool_name = "Human Ask"
    description = (
        "Request human assistance when information is insufficient or a decision is needed. "
        "Args: {question, context?}. "
        "question: the question to ask the human. "
        "context: optional context to help the human understand the situation."
    )

    def __init__(self, bus: Optional[ContextBus] = None):
        super().__init__()
        self.bus = bus

    async def execute(self, params: Dict[str, Any]) -> Any:
        question = params.get("question", "")
        context = params.get("context", "")

        if not question:
            return {"error": "Missing 'question' parameter"}

        if not self.bus:
            return {"error": "Sys error: ContextBus not wired to HumanAskTool."}

        self._logger.info(f"Human ask requested via bus: {question[:80]}")

        request_id = str(uuid.uuid4())
        req = HumanHelpRequest(
            request_id=request_id,
            requester_node_id="tool:human_ask",
            issue_type="question",
            description=question,
            context_snapshot={"context": context}
        )
        env = EventEnvelope(
            topic=BusTopic.HUMAN_HELP_REQ,
            sender_id="tool:human_ask",
            payload=req.model_dump()
        )
        await self.bus.publish(env)

        fut = asyncio.Future()

        async def _on_resp(envelope: EventEnvelope):
            try:
                resp = HumanHelpResponse(**envelope.payload)
                if resp.request_id == request_id and not fut.done():
                    fut.set_result(resp)
            except Exception as e:
                self._logger.error(f"Failed to parse human response: {e}")

        sub_id = self.bus.subscribe(
            subscriber_id=f"human_ask_wait_{request_id}",
            topics={BusTopic.HUMAN_HELP_RESP},
            callback=_on_resp,
            filter_receiver=False
        )

        try:
            # Block until human responds (timeout 5 min)
            resp = await asyncio.wait_for(fut, timeout=300)
            return {
                "status": "ok",
                "response": resp.decision,
                "message": f"Human responded: {resp.decision[:200]}"
            }
        except asyncio.TimeoutError:
            return {
                "status": "timeout",
                "message": "Human did not respond within 5 minutes. "
                           "Please proceed with your best judgment based on available information."
            }
        finally:
            self.bus.unsubscribe(sub_id)

    def get_schema(self) -> dict:
        return {
            "name": self.tool_id,
            "description": "遇到反复失败或无法决断的问题时请求人类协助",
            "parameters": {
                "type": "object",
                "properties": {
                    "question": {"type": "string", "description": "你想提问的核心问题"},
                    "context": {"type": "string", "description": "故障或求助的背景上下文"}
                },
                "required": ["question"]
            }
        }
