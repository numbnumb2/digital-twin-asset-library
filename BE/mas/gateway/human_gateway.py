"""
mas.gateway.human_gateway
==========================
并发分支安全的人类干预网关。

设计目标:
- 多个 branch 可以并行请求人类协助
- human_ask 只阻塞调用它的那个 branch
- 多个请求排队串行处理 (人类一次只能回答一个问题)
- 未请求协助的 branch 继续并行运行

机制:
- 每个请求创建一个独立的 asyncio.Future
- Gateway 将请求放入 asyncio.Queue
- Shell 启动一个 consumer 协程，从队列逐个取出请求并调用 input()
- 回答后通过 Future 唤醒对应 branch
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any, Callable, Coroutine, Dict, Optional

from mas.core.enums import BusTopic
from mas.core.protocols import (
    EventEnvelope,
    HumanHelpRequest,
    HumanHelpResponse,
)
from mas.context.context_bus import ContextBus


class HumanGateway:
    """
    并发安全的人类干预网关。

    核心机制:
    - _request_queue: 待回答的请求队列 (FIFO)
    - _pending_futures: request_id → Future 映射
    - consumer 协程从队列取请求 → input() → resolve Future
    """

    def __init__(self, bus: ContextBus):
        self._bus = bus
        self._logger = logging.getLogger("HumanGateway")
        self._sub_id: Optional[str] = None

        # ★ 请求队列: shell 的 consumer 从这里取请求
        self._request_queue: asyncio.Queue = asyncio.Queue()
        # ★ 每个请求的 Future: human_ask 阻塞在这里等待回答
        self._pending_futures: Dict[str, asyncio.Future] = {}
        # ★ 请求元数据: 保留原始 envelope 用于发送响应
        self._pending_envelopes: Dict[str, EventEnvelope] = {}

    async def start(self) -> None:
        """启动网关: 订阅 HUMAN_HELP_REQ"""
        self._sub_id = self._bus.subscribe(
            subscriber_id="__human_gateway__",
            topics={BusTopic.HUMAN_HELP_REQ},
            callback=self._on_help_request,
            filter_receiver=False,
        )
        self._logger.info("Human Gateway started (concurrent branch mode)")

    async def stop(self) -> None:
        if self._sub_id:
            self._bus.unsubscribe(self._sub_id)
        # 取消所有等待中的 Future
        for req_id, fut in self._pending_futures.items():
            if not fut.done():
                fut.set_result(HumanHelpResponse(
                    request_id=req_id, decision="(系统关闭，自动跳过)"
                ))
        self._logger.info("Human Gateway stopped")

    async def _on_help_request(self, envelope: EventEnvelope) -> None:
        """收到 HUMAN_HELP_REQ: 创建 Future 并入队"""
        payload = envelope.payload or {}
        try:
            request = HumanHelpRequest(**payload)
        except Exception:
            self._logger.error(f"Invalid help request from {envelope.sender_id}")
            return

        self._logger.info(
            f"Human help queued from {request.requester_node_id}: "
            f"{request.description[:80]}"
        )

        # 创建 Future (human_ask 会等待这个 Future)
        loop = asyncio.get_event_loop()
        fut = loop.create_future()
        self._pending_futures[request.request_id] = fut
        self._pending_envelopes[request.request_id] = envelope

        # 放入队列 (shell consumer 会取走)
        await self._request_queue.put(request)

    async def get_next_request(self, timeout: float = 0.5) -> Optional[HumanHelpRequest]:
        """
        供 Shell consumer 调用: 从队列取下一个请求。
        如果队列为空，阻塞最多 timeout 秒。
        """
        try:
            return await asyncio.wait_for(self._request_queue.get(), timeout=timeout)
        except asyncio.TimeoutError:
            return None

    async def submit_response(self, request_id: str, decision: str,
                              additional_instructions: Optional[str] = None) -> bool:
        """
        供 Shell consumer 调用: 提交人类回答。
        这会:
        1. 发布 HUMAN_HELP_RESP 到 bus (唤醒 human_ask 的 Future)
        2. resolve 对应 branch 的 Future
        """
        envelope = self._pending_envelopes.pop(request_id, None)
        fut = self._pending_futures.pop(request_id, None)

        if envelope is None:
            self._logger.warning(f"No pending request found: {request_id}")
            return False

        response = HumanHelpResponse(
            request_id=request_id,
            decision=decision,
            additional_instructions=additional_instructions,
        )

        # 发布到 bus (唤醒 human_ask 工具的 Future)
        resp_envelope = envelope.make_response(
            resp_topic=BusTopic.HUMAN_HELP_RESP,
            sender_id="__human_gateway__",
            payload=response.model_dump(),
        )
        await self._bus.publish(resp_envelope)

        self._logger.info(
            f"Human response sent for {request_id}: {decision[:50]}"
        )
        return True

    @property
    def pending_count(self) -> int:
        return self._request_queue.qsize()
