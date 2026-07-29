"""
mas.llm.client
===============
统一 LLM 调用客户端 —— Reasoning 与大模型之间的唯一接口。

供应商实现:
- OpenAICompatibleProvider: 支持 OpenAI / DeepSeek / Qwen / Kimi / Gemini / GLM 等
- AnthropicProvider: Anthropic Claude 专用格式

所有供应商均使用 httpx 异步 HTTP 客户端。
"""

from __future__ import annotations

import abc
import asyncio
import json
import logging
import time
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Set, Type

from .models import (
    CostTier,
    ModelCapability,
    ModelRegistry,
    ModelSpec,
    SpeedTier,
)
from .token_budget import (
    NodeTokenBudget,
    TokenEstimator,
    TokenUsageRecord,
)


# =============================================================================
# LLM 调用请求/响应
# =============================================================================

@dataclass
class LLMRequest:
    """LLM 调用请求 —— Reasoning 发给 LLMClient 的标准格式"""

    system_prompt: str
    user_prompt: str
    temperature: float = 0.3
    max_output_tokens: Optional[int] = None

    # 模型选择偏好
    preferred_model: Optional[str] = None
    required_capabilities: Optional[Set[ModelCapability]] = None
    max_cost_tier: Optional[CostTier] = None
    prefer_speed: bool = False

    # 结构化输出
    response_format: Optional[str] = None     # "json" / "text" / None
    json_schema: Optional[Dict[str, Any]] = None

    # 原生工具调用与多轮对话支持
    messages: Optional[List[Dict[str, Any]]] = None  # 优先级高于 system/user prompt
    tools: Optional[List[Dict[str, Any]]] = None
    tool_choice: Optional[Any] = None

    # 重试
    max_retries: int = 2
    retry_with_fallback: bool = True


@dataclass
class LLMResponse:
    """LLM 调用响应"""

    content: str
    model_id: str
    input_tokens: int
    output_tokens: int
    latency_ms: float
    cost: float = 0.0

    # 结构化解析
    parsed_json: Optional[Any] = None
    parse_error: Optional[str] = None

    # 原生工具调用结果
    tool_calls: Optional[List[Dict[str, Any]]] = None

    @property
    def total_tokens(self) -> int:
        return self.input_tokens + self.output_tokens

    @property
    def is_json_valid(self) -> bool:
        return self.parsed_json is not None and self.parse_error is None


# =============================================================================
# 供应商抽象
# =============================================================================

class LLMProvider(abc.ABC):
    """LLM 供应商抽象基类"""

    provider_name: str = "base"

    @abc.abstractmethod
    async def complete(
        self,
        model_name: str,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.3,
        max_output_tokens: Optional[int] = None,
        response_format: Optional[str] = None,
        messages: Optional[List[Dict[str, Any]]] = None,
        tools: Optional[List[Dict[str, Any]]] = None,
        tool_choice: Optional[Any] = None,
    ) -> Dict[str, Any]:
        """
        调用 LLM API。
        返回: {"content": str, "tool_calls": list, "input_tokens": int, "output_tokens": int}
        """
        ...


# =============================================================================
# OpenAI 兼容供应商 (DeepSeek / Qwen / Kimi / Gemini / GLM / OpenAI)
# =============================================================================

class OpenAICompatibleProvider(LLMProvider):
    """
    OpenAI Chat Completions 兼容供应商。

    支持所有使用 /v1/chat/completions 接口的模型服务:
    - OpenAI:   https://api.openai.com/v1
    - DeepSeek: https://api.deepseek.com/v1
    - Qwen:     https://dashscope.aliyuncs.com/compatible-mode/v1
    - Kimi:     https://api.moonshot.cn/v1
    - Gemini:   https://generativelanguage.googleapis.com/v1beta/openai
    - GLM:      https://open.bigmodel.cn/api/paas/v4
    - Ollama:   http://localhost:11434/v1
    """

    def __init__(
        self,
        provider_name: str,
        api_key: str,
        base_url: str = "https://api.openai.com/v1",
        timeout: float = 120.0,
    ):
        self.provider_name = provider_name
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")
        self._timeout = timeout
        self._logger = logging.getLogger(f"LLM.{provider_name}")

    async def complete(
        self,
        model_name: str,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.3,
        max_output_tokens: Optional[int] = None,
        response_format: Optional[str] = None,
        messages: Optional[List[Dict[str, Any]]] = None,
        tools: Optional[List[Dict[str, Any]]] = None,
        tool_choice: Optional[Any] = None,
    ) -> Dict[str, Any]:
        import httpx

        url = f"{self._base_url}/chat/completions"

        if messages is not None:
            final_messages = messages
        else:
            final_messages = []
            if system_prompt:
                final_messages.append({"role": "system", "content": system_prompt})
            if user_prompt:
                final_messages.append({"role": "user", "content": user_prompt})

        body: Dict[str, Any] = {
            "model": model_name,
            "messages": final_messages,
            "temperature": temperature,
        }
        if max_output_tokens:
            body["max_tokens"] = max_output_tokens
        if response_format == "json":
            body["response_format"] = {"type": "json_object"}
        if tools:
            body["tools"] = tools
            if tool_choice:
                body["tool_choice"] = tool_choice

        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self._api_key}",
        }

        self._logger.debug(f"POST {url} model={model_name}")

        async with httpx.AsyncClient(timeout=self._timeout) as client:
            resp = await client.post(url, json=body, headers=headers)
            resp.raise_for_status()
            data = resp.json()

        # 解析标准 OpenAI 响应格式
        choice = data["choices"][0]
        content = choice["message"].get("content", "") or ""
        tool_calls = choice["message"].get("tool_calls", None)
        usage = data.get("usage", {})

        return {
            "content": content,
            "tool_calls": tool_calls,
            "input_tokens": usage.get("prompt_tokens", 0),
            "output_tokens": usage.get("completion_tokens", 0),
        }


# =============================================================================
# Anthropic 专用供应商
# =============================================================================

class AnthropicProvider(LLMProvider):
    """
    Anthropic Claude Messages API 供应商。
    使用 /v1/messages 接口。
    """

    provider_name = "anthropic"

    def __init__(
        self,
        api_key: str,
        base_url: str = "https://api.anthropic.com",
        timeout: float = 120.0,
    ):
        self._api_key = api_key
        self._base_url = base_url.rstrip("/")
        self._timeout = timeout
        self._logger = logging.getLogger("LLM.anthropic")

    async def complete(
        self,
        model_name: str,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.3,
        max_output_tokens: Optional[int] = None,
        response_format: Optional[str] = None,
        messages: Optional[List[Dict[str, Any]]] = None,
        tools: Optional[List[Dict[str, Any]]] = None,
        tool_choice: Optional[Any] = None,
    ) -> Dict[str, Any]:
        import httpx

        url = f"{self._base_url}/v1/messages"

        if messages is not None:
            final_messages = messages
        else:
            final_messages = [{"role": "user", "content": user_prompt}] if user_prompt else []

        body: Dict[str, Any] = {
            "model": model_name,
            "max_tokens": max_output_tokens or 8192,
            "messages": final_messages,
            "temperature": temperature,
        }
        if system_prompt:
            body["system"] = system_prompt
        if tools:
            body["tools"] = tools
            if tool_choice:
                body["tool_choice"] = tool_choice

        headers = {
            "Content-Type": "application/json",
            "x-api-key": self._api_key,
            "anthropic-version": "2023-06-01",
        }

        self._logger.debug(f"POST {url} model={model_name}")

        async with httpx.AsyncClient(timeout=self._timeout) as client:
            resp = await client.post(url, json=body, headers=headers)
            resp.raise_for_status()
            data = resp.json()

        # Anthropic 响应格式
        content_blocks = data.get("content", [])
        content = ""
        tool_calls = []
        for block in content_blocks:
            if block.get("type") == "text":
                content += block.get("text", "")
            elif block.get("type") == "tool_use":
                # transform to OpenAI format internally
                tool_calls.append({
                    "id": block.get("id"),
                    "type": "function",
                    "function": {
                        "name": block.get("name"),
                        "arguments": json.dumps(block.get("input", {}))
                    }
                })

        usage = data.get("usage", {})

        return {
            "content": content,
            "tool_calls": tool_calls if tool_calls else None,
            "input_tokens": usage.get("input_tokens", 0),
            "output_tokens": usage.get("output_tokens", 0),
        }


# =============================================================================
# 模型路由器
# =============================================================================

class LLMRouter:
    """
    模型路由器 —— 根据请求需求选择最优模型。

    路由策略:
    1. 如果 request.preferred_model 指定 → 直接使用
    2. 根据 required_capabilities + max_cost_tier + prefer_speed 搜索
    3. 降级: 回退到 default_model → fallback_model
    """

    def __init__(self, registry: ModelRegistry):
        self._registry = registry
        self._logger = logging.getLogger("LLMRouter")

        # 默认模型（运行时设置，启动时从配置加载）
        self.default_model: str = ""
        self.fallback_model: str = ""

    def select_model(self, request: LLMRequest) -> ModelSpec:
        """
        为请求选择模型。

        优先级:
        1. request.preferred_model (调用方明确指定)
        2. self.default_model (用户在 Shell 设置的默认)
        3. find_best (按能力/成本自动搜索)
        4. fallback_model
        5. 任意可用模型
        """

        # 1. 调用方明确指定
        if request.preferred_model:
            model = self._registry.get(request.preferred_model)
            if model and model.is_available:
                return model
            self._logger.warning(f"Preferred model {request.preferred_model} unavailable")

        # 2. ★ 用户设置的默认模型 (最高日常优先级)
        if self.default_model:
            model = self._registry.get(self.default_model)
            if model and model.is_available:
                return model
            self._logger.warning(f"Default model {self.default_model} unavailable")

        # 3. 按条件自动搜索 (仅当默认不可用时)
        model = self._registry.find_best(
            required_capabilities=request.required_capabilities,
            max_cost_tier=request.max_cost_tier,
            prefer_speed=request.prefer_speed,
        )
        if model:
            return model

        # 4. 回退模型
        if self.fallback_model:
            model = self._registry.get(self.fallback_model)
            if model and model.is_available:
                return model

        # 5. 兜底
        available = self._registry.list_available()
        if available:
            return available[0]

        raise RuntimeError(
            "No available LLM model. Use [m add] to configure a model with API key."
        )

    def select_fallback(self, failed_model_id: str) -> Optional[ModelSpec]:
        """为失败的模型选择降级替代"""
        failed = self._registry.get(failed_model_id)
        if not failed:
            if self.fallback_model:
                return self._registry.get(self.fallback_model)
            return None

        # 尝试同供应商的其他模型
        same_provider = self._registry.get_by_provider(failed.provider)
        cheaper = [m for m in same_provider if m.model_id != failed_model_id and m.is_available]
        if cheaper:
            return cheaper[0]

        # 跨供应商降级
        if self.fallback_model:
            return self._registry.get(self.fallback_model)
        available = self._registry.list_available()
        for m in available:
            if m.model_id != failed_model_id:
                return m
        return None


# =============================================================================
# 统一 LLM 客户端
# =============================================================================

class LLMClient:
    """
    统一 LLM 客户端 —— Reasoning 的唯一接口。

    流程:
    1. Reasoning 构造 LLMRequest
    2. LLMRouter 选择模型
    3. LLMProvider 执行调用
    4. 结果解析、预算记录、重试/降级
    5. 返回 LLMResponse
    """

    def __init__(
        self,
        registry: Optional[ModelRegistry] = None,
        default_budget: Optional[NodeTokenBudget] = None,
        max_concurrent_per_provider: int = 3,
    ):
        self._registry = registry or ModelRegistry()
        self._router = LLMRouter(self._registry)
        self._providers: Dict[str, LLMProvider] = {}
        self._logger = logging.getLogger("LLMClient")
        self._default_budget = default_budget or NodeTokenBudget()

        # ★ 并发控制: 每个 provider 限制同时 N 个请求
        self._max_concurrent = max_concurrent_per_provider
        self._provider_semaphores: Dict[str, asyncio.Semaphore] = {}

    # ─────────────────────────────────────────────────────────────
    # 供应商管理
    # ─────────────────────────────────────────────────────────────

    def register_provider(self, provider: LLMProvider) -> None:
        """注册 LLM 供应商"""
        self._providers[provider.provider_name] = provider
        self._provider_semaphores[provider.provider_name] = asyncio.Semaphore(
            self._max_concurrent
        )
        self._logger.info(f"Provider registered: {provider.provider_name}")

    def has_provider(self, provider_name: str) -> bool:
        return provider_name in self._providers

    def _get_provider(self, model: ModelSpec) -> LLMProvider:
        """获取模型对应的供应商"""
        provider = self._providers.get(model.provider)
        if provider:
            return provider
        raise RuntimeError(
            f"No provider registered for '{model.provider}'. "
            f"Available: {list(self._providers.keys())}"
        )

    def _get_semaphore(self, provider_name: str) -> asyncio.Semaphore:
        """获取供应商的并发信号量"""
        if provider_name not in self._provider_semaphores:
            self._provider_semaphores[provider_name] = asyncio.Semaphore(
                self._max_concurrent
            )
        return self._provider_semaphores[provider_name]

    # ─────────────────────────────────────────────────────────────
    # 核心调用接口
    # ─────────────────────────────────────────────────────────────

    async def complete(
        self,
        request: LLMRequest,
        budget: Optional[NodeTokenBudget] = None,
    ) -> LLMResponse:
        """
        执行 LLM 调用。

        并发保护:
        - 每个 provider 最多 N 个并发请求 (semaphore)
        - 失败时指数退避 (1s, 2s, 4s...)
        - 同一模型重试 max_retries 次后才降级到 fallback
        """
        tracker = budget or self._default_budget
        model = self._router.select_model(request)

        if tracker.is_exhausted():
            raise RuntimeError(f"Token budget exhausted: {tracker.summary()}")

        last_error: Optional[Exception] = None
        attempted_models: List[str] = []

        for attempt in range(request.max_retries + 1):
            if attempt > 0 and model.model_id in attempted_models and request.retry_with_fallback:
                # 同一模型已经重试过了, 尝试降级
                fallback = self._router.select_fallback(model.model_id)
                if fallback and fallback.model_id not in attempted_models:
                    model = fallback
                else:
                    break

            if model.model_id not in attempted_models:
                attempted_models.append(model.model_id)

            # ★ 指数退避 (第一次不等, 之后 1s, 2s, 4s...)
            if attempt > 0:
                backoff = min(2 ** (attempt - 1), 8)
                self._logger.info(f"Retry backoff: {backoff}s before attempt {attempt+1}")
                await asyncio.sleep(backoff)

            try:
                # ★ 通过 semaphore 限制并发
                sem = self._get_semaphore(model.provider)
                async with sem:
                    response = await self._do_call(request, model)

                usage = TokenUsageRecord(
                    model_id=model.model_id,
                    input_tokens=response.input_tokens,
                    output_tokens=response.output_tokens,
                    total_tokens=response.total_tokens,
                    estimated_cost=response.cost,
                )
                tracker.record(usage)

                # ★ Debug prompt dump (全阶段: 所有 LLM 调用都经过这里)
                import os
                if os.environ.get("MAS_DEBUG_PROMPTS") == "1":
                    self._dump_prompt_debug(request, response, model)

                return response
            except Exception as e:
                last_error = e
                self._logger.warning(
                    f"LLM call failed (attempt {attempt+1}/{request.max_retries+1}): "
                    f"model={model.model_id} error={e}"
                )

        raise RuntimeError(
            f"LLM call failed after {request.max_retries + 1} attempts. "
            f"Models tried: {attempted_models}. Last error: {last_error}"
        )

    async def complete_simple(
        self,
        system_prompt: str,
        user_prompt: str,
        budget: Optional[NodeTokenBudget] = None,
        **kwargs: Any,
    ) -> str:
        """简化调用接口 —— 直接返回文本"""
        request = LLMRequest(system_prompt=system_prompt, user_prompt=user_prompt, **kwargs)
        response = await self.complete(request, budget)
        return response.content

    async def complete_json(
        self,
        system_prompt: str,
        user_prompt: str,
        budget: Optional[NodeTokenBudget] = None,
        **kwargs: Any,
    ) -> Any:
        """JSON 结构化输出接口"""
        request = LLMRequest(
            system_prompt=system_prompt, user_prompt=user_prompt,
            response_format="json", **kwargs,
        )
        response = await self.complete(request, budget)
        if response.is_json_valid:
            return response.parsed_json
        raise ValueError(f"JSON parse failed: {response.parse_error}")

    # ─────────────────────────────────────────────────────────────
    # 内部调用
    # ─────────────────────────────────────────────────────────────

    _debug_counter: int = 0  # 类级别计数器

    def _dump_prompt_debug(self, request: LLMRequest, response: LLMResponse,
                           model: ModelSpec) -> None:
        """Debug: 将完整 prompt 和 LLM 响应写入文件（全阶段覆盖）"""
        try:
            import re as _re, datetime
            import json
            from pathlib import Path
            dump_dir = Path("debug_output/prompts")
            dump_dir.mkdir(parents=True, exist_ok=True)

            LLMClient._debug_counter += 1
            idx = LLMClient._debug_counter

            # 从 system_prompt 首行提取阶段标签
            if request.messages and len(request.messages) > 0:
                first_line = str(request.messages[0].get("content", ""))[:80].split("\n")[0]
            else:
                first_line = (request.system_prompt or "")[:80].split("\n")[0]
                
            # 简化标签
            import re as _re2
            label = _re2.sub(r'[^\w\u4e00-\u9fff]', '_', first_line)[:30].strip('_') or "llm_call"

            filename = f"{idx:03d}_{label}.txt"
            ts = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            resp_fmt = request.response_format or "text"

            if request.messages:
                msg_dump_parts = []
                for m in request.messages:
                    role = m.get('role', 'unknown').upper()
                    m_content = m.get('content', '')
                    t_calls = m.get('tool_calls')
                    if t_calls:
                        t_calls_str = json.dumps(t_calls, ensure_ascii=False, indent=2)
                        msg_dump_parts.append(f"[{role}]\n{m_content}\n[TOOL CALLS]: {t_calls_str}\n{'-'*60}")
                    else:
                        msg_dump_parts.append(f"[{role}]\n{m_content}\n{'-'*60}")
                msg_dump = "\n".join(msg_dump_parts)
                prompt_content = f"{'─'*40} MESSAGES {'─'*40}\n\n{msg_dump}\n\n"
                sys_len = sum(len(str(m.get('content', ''))) for m in request.messages if m.get('role') == 'system')
                usr_len = sum(len(str(m.get('content', ''))) for m in request.messages if m.get('role') == 'user')
            else:
                prompt_content = (
                    f"{'─'*40} SYSTEM PROMPT {'─'*40}\n\n"
                    f"{request.system_prompt or ''}\n\n"
                    f"{'─'*40} USER PROMPT {'─'*42}\n\n"
                    f"{request.user_prompt or ''}\n\n"
                )
                sys_len = len(request.system_prompt or "")
                usr_len = len(request.user_prompt or "")

            tool_calls_text = json.dumps(response.tool_calls, ensure_ascii=False, indent=2) if response.tool_calls else "无"

            content = (
                f"{'='*80}\n"
                f"  #{idx}  |  Time: {ts}  |  Model: {model.model_id}\n"
                f"  Format: {resp_fmt}  |  "
                f"Tokens: in={response.input_tokens} out={response.output_tokens}\n"
                f"  System: {sys_len} chars  |  "
                f"User/Messages: {usr_len} chars  |  "
                f"Response: {len(response.content or '')} chars\n"
                f"{'='*80}\n\n"
                f"{prompt_content}"
                f"{'─'*40} LLM RESPONSE {'─'*40}\n\n"
                f"Content:\n{response.content or ''}\n\n"
                f"Tool Calls:\n{tool_calls_text}\n\n"
                f"{'='*80}\n"
            )
            (dump_dir / filename).write_text(content, encoding="utf-8")
        except Exception as e:
            self._logger.debug(f"Debug prompt dump failed: {e}")

    async def _do_call(self, request: LLMRequest, model: ModelSpec) -> LLMResponse:
        """执行单次 LLM API 调用"""
        provider = self._get_provider(model)

        # 清理 surrogates 防止 httpx / json 编码崩溃
        safe_system = str(request.system_prompt).encode('utf-8', 'replace').decode('utf-8') if request.system_prompt else ""
        safe_user = str(request.user_prompt).encode('utf-8', 'replace').decode('utf-8') if request.user_prompt else ""

        # ★ Prompt 大小安全检查: 估算 token 数，超出模型窗口时截断
        est_tokens = TokenEstimator.estimate_text(safe_system + safe_user)
        max_input = int(model.usable_window * 0.85)  # 预留 15% 给输出
        if est_tokens > max_input:
            self._logger.warning(
                f"Prompt too large: ~{est_tokens} tokens > {max_input} limit "
                f"(model={model.model_id}, window={model.usable_window}). Truncating."
            )
            # 截断 user_prompt: 保留头部和尾部各 40%，中间用省略标记
            max_chars = int(max_input * 1.5)  # 粗估字符数
            if len(safe_user) > max_chars:
                keep = max_chars // 2
                safe_user = (
                    safe_user[:keep]
                    + "\n\n... [内容过长已截断] ...\n\n"
                    + safe_user[-keep:]
                )

        start_time = time.monotonic()
        raw = await provider.complete(
            model_name=model.model_name,
            system_prompt=safe_system,
            user_prompt=safe_user,
            temperature=request.temperature,
            max_output_tokens=request.max_output_tokens or model.max_output_tokens,
            response_format=request.response_format,
            messages=request.messages,
            tools=request.tools,
            tool_choice=request.tool_choice,
        )
        latency_ms = (time.monotonic() - start_time) * 1000

        content = raw.get("content", "")
        tool_calls = raw.get("tool_calls", None)
        input_tokens = raw.get("input_tokens", 0)
        output_tokens = raw.get("output_tokens", 0)

        cost = (
            (input_tokens / 1000) * model.input_cost_per_1k
            + (output_tokens / 1000) * model.output_cost_per_1k
        )

        # JSON 解析
        parsed_json = None
        parse_error = None
        if request.response_format == "json":
            try:
                cleaned = content.strip()
                if cleaned.startswith("```"):
                    cleaned = cleaned.split("\n", 1)[1].rsplit("```", 1)[0]
                parsed_json = json.loads(cleaned)
            except (json.JSONDecodeError, IndexError) as e:
                parse_error = str(e)

        return LLMResponse(
            content=content,
            model_id=model.model_id,
            input_tokens=input_tokens,
            output_tokens=output_tokens,
            latency_ms=latency_ms,
            cost=cost,
            parsed_json=parsed_json,
            parse_error=parse_error,
            tool_calls=tool_calls,
        )

    # ─────────────────────────────────────────────────────────────
    # 查询接口
    # ─────────────────────────────────────────────────────────────

    @property
    def registry(self) -> ModelRegistry:
        return self._registry

    @property
    def router(self) -> LLMRouter:
        return self._router

    def get_model_for_task(
        self,
        required_capabilities: Optional[Set[ModelCapability]] = None,
        **kwargs: Any,
    ) -> ModelSpec:
        """Reasoning 查询任务对应的模型规格（用于预算评估）"""
        request = LLMRequest(
            system_prompt="", user_prompt="",
            required_capabilities=required_capabilities, **kwargs,
        )
        return self._router.select_model(request)