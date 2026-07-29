"""
mas.config.model_catalog
=========================
主流模型预置参数目录。

用户通过 Shell 添加模型时只需要选择供应商+模型、填写 API Key，
其余参数（上下文窗口、成本、能力标签）全部从本目录自动填充。

支持的供应商:
- Anthropic (Claude 系列)
- OpenAI (GPT 系列)
- DeepSeek (V3 / R1)
- Google (Gemini 系列)
- Alibaba (通义千问 Qwen 系列)
- Moonshot (Kimi)
- Zhipu (智谱 GLM 系列)
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Dict, List, Set

from mas.llm.models import (
    CostTier,
    ModelCapability as Cap,
    SpeedTier,
)


# =============================================================================
# 供应商信息
# =============================================================================

@dataclass(frozen=True)
class ProviderInfo:
    """供应商元信息"""
    provider_id: str
    display_name: str
    base_url: str               # 默认 API 端点
    api_format: str             # "openai_compat" | "anthropic" | "google"
    env_key_name: str           # 环境变量名 (可选读取)
    docs_url: str               # 文档链接 (提示用户去哪申请)


PROVIDERS: Dict[str, ProviderInfo] = {
    "anthropic": ProviderInfo(
        provider_id="anthropic",
        display_name="Anthropic (Claude)",
        base_url="https://api.anthropic.com",
        api_format="anthropic",
        env_key_name="ANTHROPIC_API_KEY",
        docs_url="https://console.anthropic.com/",
    ),
    "openai": ProviderInfo(
        provider_id="openai",
        display_name="OpenAI (GPT)",
        base_url="https://api.openai.com/v1",
        api_format="openai_compat",
        env_key_name="OPENAI_API_KEY",
        docs_url="https://platform.openai.com/api-keys",
    ),
    "deepseek": ProviderInfo(
        provider_id="deepseek",
        display_name="DeepSeek",
        base_url="https://api.deepseek.com/v1",
        api_format="openai_compat",
        env_key_name="DEEPSEEK_API_KEY",
        docs_url="https://platform.deepseek.com/api_keys",
    ),
    "google": ProviderInfo(
        provider_id="google",
        display_name="Google (Gemini)",
        base_url="https://generativelanguage.googleapis.com/v1beta/openai",
        api_format="openai_compat",
        env_key_name="GOOGLE_API_KEY",
        docs_url="https://aistudio.google.com/apikey",
    ),
    "alibaba": ProviderInfo(
        provider_id="alibaba",
        display_name="阿里云 (通义千问 Qwen)",
        base_url="https://dashscope.aliyuncs.com/compatible-mode/v1",
        api_format="openai_compat",
        env_key_name="DASHSCOPE_API_KEY",
        docs_url="https://dashscope.console.aliyun.com/apiKey",
    ),
    "moonshot": ProviderInfo(
        provider_id="moonshot",
        display_name="Moonshot (Kimi)",
        base_url="https://api.moonshot.cn/v1",
        api_format="openai_compat",
        env_key_name="MOONSHOT_API_KEY",
        docs_url="https://platform.moonshot.cn/console/api-keys",
    ),
    "zhipu": ProviderInfo(
        provider_id="zhipu",
        display_name="智谱 (GLM)",
        base_url="https://open.bigmodel.cn/api/paas/v4",
        api_format="openai_compat",
        env_key_name="ZHIPU_API_KEY",
        docs_url="https://open.bigmodel.cn/usercenter/apikeys",
    ),
}


# =============================================================================
# 预置模型参数目录
# =============================================================================

@dataclass(frozen=True)
class CatalogEntry:
    """目录中的一条模型记录"""
    provider: str
    model_name: str             # API 调用名
    display_name: str
    context_window: int
    max_output_tokens: int
    cost_tier: CostTier
    speed_tier: SpeedTier
    input_cost_per_1k: float
    output_cost_per_1k: float
    capabilities: Set[Cap]


# 完整能力集 (快捷变量)
_FULL = {Cap.TEXT_GENERATION, Cap.CODE_GENERATION, Cap.VISION,
         Cap.TOOL_USE, Cap.LONG_CONTEXT, Cap.REASONING, Cap.STRUCTURED_OUTPUT}
_STD  = {Cap.TEXT_GENERATION, Cap.CODE_GENERATION,
         Cap.TOOL_USE, Cap.STRUCTURED_OUTPUT}
_LONG = _STD | {Cap.LONG_CONTEXT}
_FULL_NO_VISION = _FULL - {Cap.VISION}


MODEL_CATALOG: Dict[str, CatalogEntry] = {
    # ─── Anthropic ───
    "anthropic/claude-sonnet-4": CatalogEntry(
        provider="anthropic", model_name="claude-sonnet-4-20250514",
        display_name="Claude Sonnet 4", context_window=200_000,
        max_output_tokens=16_384, cost_tier=CostTier.MEDIUM, speed_tier=SpeedTier.FAST,
        input_cost_per_1k=0.003, output_cost_per_1k=0.015, capabilities=_FULL,
    ),
    "anthropic/claude-haiku-4": CatalogEntry(
        provider="anthropic", model_name="claude-haiku-4-5-20251001",
        display_name="Claude Haiku 4.5", context_window=200_000,
        max_output_tokens=8_192, cost_tier=CostTier.LOW, speed_tier=SpeedTier.FAST,
        input_cost_per_1k=0.0008, output_cost_per_1k=0.004, capabilities=_FULL - {Cap.REASONING},
    ),
    "anthropic/claude-opus-4": CatalogEntry(
        provider="anthropic", model_name="claude-opus-4-20250514",
        display_name="Claude Opus 4", context_window=200_000,
        max_output_tokens=32_000, cost_tier=CostTier.PREMIUM, speed_tier=SpeedTier.SLOW,
        input_cost_per_1k=0.015, output_cost_per_1k=0.075, capabilities=_FULL,
    ),

    # ─── OpenAI ───
    "openai/gpt-4o": CatalogEntry(
        provider="openai", model_name="gpt-4o",
        display_name="GPT-4o", context_window=128_000,
        max_output_tokens=16_384, cost_tier=CostTier.MEDIUM, speed_tier=SpeedTier.FAST,
        input_cost_per_1k=0.0025, output_cost_per_1k=0.01, capabilities=_FULL,
    ),
    "openai/gpt-4o-mini": CatalogEntry(
        provider="openai", model_name="gpt-4o-mini",
        display_name="GPT-4o Mini", context_window=128_000,
        max_output_tokens=16_384, cost_tier=CostTier.LOW, speed_tier=SpeedTier.FAST,
        input_cost_per_1k=0.00015, output_cost_per_1k=0.0006, capabilities=_FULL,
    ),
    "openai/o3-mini": CatalogEntry(
        provider="openai", model_name="o3-mini",
        display_name="o3-mini", context_window=200_000,
        max_output_tokens=100_000, cost_tier=CostTier.MEDIUM, speed_tier=SpeedTier.MEDIUM,
        input_cost_per_1k=0.0011, output_cost_per_1k=0.0044, capabilities=_FULL | {Cap.REASONING},
    ),

    # ─── DeepSeek ───
    "deepseek/deepseek-chat": CatalogEntry(
        provider="deepseek", model_name="deepseek-chat",
        display_name="DeepSeek V3", context_window=64_000,
        max_output_tokens=8_192, cost_tier=CostTier.LOW, speed_tier=SpeedTier.FAST,
        input_cost_per_1k=0.00014, output_cost_per_1k=0.00028,
        capabilities=_LONG | {Cap.REASONING},
    ),
    "deepseek/deepseek-reasoner": CatalogEntry(
        provider="deepseek", model_name="deepseek-reasoner",
        display_name="DeepSeek R1", context_window=64_000,
        max_output_tokens=16_384, cost_tier=CostTier.LOW, speed_tier=SpeedTier.MEDIUM,
        input_cost_per_1k=0.00055, output_cost_per_1k=0.0022,
        capabilities=_STD | {Cap.REASONING},
    ),

    # ─── Google Gemini ───
    "google/gemini-2.5-flash": CatalogEntry(
        provider="google", 
        model_name="gemini-2.5-flash", # 最新的 2.5 Flash
        display_name="Gemini 2.5 Flash", 
        context_window=1_048_576,
        max_output_tokens=8_192, 
        cost_tier=CostTier.LOW, speed_tier=SpeedTier.FAST,
        input_cost_per_1k=0.0001, output_cost_per_1k=0.0004,
        capabilities=_FULL,
    ),
    "google/gemini-3-flash-preview": CatalogEntry(
        provider="google", 
        model_name="gemini-3-flash-preview", # 截图中展示的最新预览版
        display_name="Gemini 3 Flash Preview", 
        context_window=1_048_576,
        max_output_tokens=8_192, 
        cost_tier=CostTier.LOW, speed_tier=SpeedTier.FAST,
        input_cost_per_1k=0.0001, output_cost_per_1k=0.0004,
        capabilities=_FULL,
    ),

    # ─── 阿里云 通义千问 Qwen ───
    "alibaba/qwen-plus": CatalogEntry(
        provider="alibaba", model_name="qwen-plus",
        display_name="通义千问 Plus", context_window=131_072,
        max_output_tokens=8_192, cost_tier=CostTier.LOW, speed_tier=SpeedTier.FAST,
        input_cost_per_1k=0.0005, output_cost_per_1k=0.002,
        capabilities=_LONG,
    ),
    "alibaba/qwen-max": CatalogEntry(
        provider="alibaba", model_name="qwen-max",
        display_name="通义千问 Max", context_window=131_072,
        max_output_tokens=8_192, cost_tier=CostTier.MEDIUM, speed_tier=SpeedTier.FAST,
        input_cost_per_1k=0.002, output_cost_per_1k=0.006,
        capabilities=_LONG | {Cap.REASONING},
    ),
    "alibaba/qwen-turbo": CatalogEntry(
        provider="alibaba", model_name="qwen-turbo",
        display_name="通义千问 Turbo", context_window=131_072,
        max_output_tokens=8_192, cost_tier=CostTier.LOW, speed_tier=SpeedTier.FAST,
        input_cost_per_1k=0.00015, output_cost_per_1k=0.0003,
        capabilities=_LONG,
    ),

    # ─── Moonshot Kimi ───
    "moonshot/moonshot-v1-auto": CatalogEntry(
        provider="moonshot", model_name="moonshot-v1-auto",
        display_name="Kimi (Auto)", context_window=128_000,
        max_output_tokens=8_192, cost_tier=CostTier.LOW, speed_tier=SpeedTier.FAST,
        input_cost_per_1k=0.001, output_cost_per_1k=0.002,
        capabilities=_LONG,
    ),
    "moonshot/moonshot-v1-128k": CatalogEntry(
        provider="moonshot", model_name="moonshot-v1-128k",
        display_name="Kimi 128K", context_window=128_000,
        max_output_tokens=8_192, cost_tier=CostTier.MEDIUM, speed_tier=SpeedTier.MEDIUM,
        input_cost_per_1k=0.006, output_cost_per_1k=0.006,
        capabilities=_LONG,
    ),

    # ─── 智谱 GLM ───
    "zhipu/glm-4-plus": CatalogEntry(
        provider="zhipu", model_name="glm-4-plus",
        display_name="GLM-4 Plus", context_window=128_000,
        max_output_tokens=4_096, cost_tier=CostTier.MEDIUM, speed_tier=SpeedTier.FAST,
        input_cost_per_1k=0.005, output_cost_per_1k=0.005,
        capabilities=_LONG | {Cap.VISION},
    ),
    "zhipu/glm-4-flash": CatalogEntry(
        provider="zhipu", model_name="glm-4-flash",
        display_name="GLM-4 Flash", context_window=128_000,
        max_output_tokens=4_096, cost_tier=CostTier.FREE, speed_tier=SpeedTier.FAST,
        input_cost_per_1k=0.0, output_cost_per_1k=0.0,
        capabilities=_LONG,
    ),
}


# =============================================================================
# 查询辅助
# =============================================================================

def list_providers() -> List[ProviderInfo]:
    """返回所有支持的供应商"""
    return list(PROVIDERS.values())


def list_models_for_provider(provider_id: str) -> List[CatalogEntry]:
    """返回某供应商下的所有预置模型"""
    return [m for m in MODEL_CATALOG.values() if m.provider == provider_id]


def get_catalog_entry(model_id: str) -> CatalogEntry | None:
    """按 model_id 获取目录条目"""
    return MODEL_CATALOG.get(model_id)


def get_provider_info(provider_id: str) -> ProviderInfo | None:
    """按 provider_id 获取供应商信息"""
    return PROVIDERS.get(provider_id)
