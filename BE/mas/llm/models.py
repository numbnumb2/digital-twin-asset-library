"""
mas.llm.models
===============
模型注册表 —— 定义所有可用 LLM 的能力参数。

每个模型条目描述:
- 上下文窗口大小 (context_window)
- 有效可用窗口 (usable_window = context_window - 安全裕量)
- 单次输出上限 (max_output_tokens)
- 成本等级 / 速度等级
- 能力标签 (vision, code, reasoning 等)
- 供应商信息

Reasoning 在做上下文预算评估时依赖这些参数。
"""

from __future__ import annotations

import logging
from enum import Enum
from typing import Dict, List, Optional, Set

from pydantic import BaseModel, Field


class CostTier(str, Enum):
    """成本等级"""
    FREE    = "FREE"
    LOW     = "LOW"
    MEDIUM  = "MEDIUM"
    HIGH    = "HIGH"
    PREMIUM = "PREMIUM"


class SpeedTier(str, Enum):
    """响应速度等级"""
    FAST   = "FAST"       # < 2s 首 token
    MEDIUM = "MEDIUM"     # 2-5s
    SLOW   = "SLOW"       # > 5s (适合批处理)


class ModelCapability(str, Enum):
    """模型能力标签"""
    TEXT_GENERATION  = "TEXT_GENERATION"
    CODE_GENERATION  = "CODE_GENERATION"
    VISION           = "VISION"
    TOOL_USE         = "TOOL_USE"
    LONG_CONTEXT     = "LONG_CONTEXT"     # > 100k context
    REASONING        = "REASONING"         # 强推理能力
    STRUCTURED_OUTPUT = "STRUCTURED_OUTPUT" # JSON mode
    EMBEDDING        = "EMBEDDING"


class ModelSpec(BaseModel):
    """单个模型的完整规格"""

    model_id: str                          # 全局唯一标识 e.g. "anthropic/claude-sonnet-4-20250514"
    provider: str                          # 供应商 e.g. "anthropic", "openai", "local"
    model_name: str                        # API 调用名 e.g. "claude-sonnet-4-20250514"
    display_name: str                      # 人类可读名

    # --- 上下文窗口参数 (核心) ---
    context_window: int                    # 总上下文窗口 (tokens)
    max_output_tokens: int                 # 单次最大输出 (tokens)
    safety_margin_ratio: float = 0.15      # 安全裕量比例 (15%)

    # --- 成本与速度 ---
    cost_tier: CostTier = CostTier.MEDIUM
    speed_tier: SpeedTier = SpeedTier.MEDIUM
    input_cost_per_1k: float = 0.0         # $/1k input tokens
    output_cost_per_1k: float = 0.0        # $/1k output tokens

    # --- 能力 ---
    capabilities: Set[ModelCapability] = Field(default_factory=set)

    # --- 可用性 ---
    is_available: bool = True
    rate_limit_rpm: int = 60               # 每分钟请求数上限

    @property
    def usable_window(self) -> int:
        """有效可用窗口 = 总窗口 - 安全裕量 - 输出预留"""
        margin = int(self.context_window * self.safety_margin_ratio)
        return self.context_window - margin - self.max_output_tokens

    @property
    def safe_input_budget(self) -> int:
        """安全的输入 token 预算（留出输出空间和裕量）"""
        return self.usable_window

    def supports(self, capability: ModelCapability) -> bool:
        return capability in self.capabilities


# =============================================================================
# 模型注册表 (启动时从配置文件加载，不再有硬编码假模型)
# =============================================================================


class ModelRegistry:
    """
    模型注册表 —— 管理所有可用模型的元信息。
    供 LLMRouter 做模型选择决策。

    启动时由 ConfigManager.build_model_specs() 填充。
    """

    def __init__(self, load_builtins: bool = False):
        self._models: Dict[str, ModelSpec] = {}
        self._logger = logging.getLogger("ModelRegistry")
        # load_builtins 保留为兼容参数但不再加载任何硬编码模型

    def register(self, spec: ModelSpec) -> None:
        self._models[spec.model_id] = spec
        self._logger.info(f"Model registered: {spec.model_id} (window={spec.context_window})")

    def remove(self, model_id: str) -> bool:
        """移除一个模型。成功返回 True"""
        if model_id in self._models:
            del self._models[model_id]
            self._logger.info(f"Model removed: {model_id}")
            return True
        return False

    def get(self, model_id: str) -> Optional[ModelSpec]:
        return self._models.get(model_id)

    def get_by_provider(self, provider: str) -> List[ModelSpec]:
        return [m for m in self._models.values() if m.provider == provider and m.is_available]

    def find_best(
        self,
        required_capabilities: Optional[Set[ModelCapability]] = None,
        min_context_window: int = 0,
        max_cost_tier: Optional[CostTier] = None,
        prefer_speed: bool = False,
    ) -> Optional[ModelSpec]:
        """
        按条件查找最优模型。
        用于 LLMRouter 的自动模型选择。
        """
        candidates = [m for m in self._models.values() if m.is_available]

        if required_capabilities:
            candidates = [
                m for m in candidates
                if required_capabilities.issubset(m.capabilities)
            ]

        if min_context_window > 0:
            candidates = [m for m in candidates if m.context_window >= min_context_window]

        if max_cost_tier:
            tier_order = list(CostTier)
            max_idx = tier_order.index(max_cost_tier)
            candidates = [m for m in candidates if tier_order.index(m.cost_tier) <= max_idx]

        if not candidates:
            return None

        # 排序：速度优先 or 能力优先
        if prefer_speed:
            speed_order = {SpeedTier.FAST: 0, SpeedTier.MEDIUM: 1, SpeedTier.SLOW: 2}
            candidates.sort(key=lambda m: (speed_order.get(m.speed_tier, 9), m.context_window))
        else:
            # 默认：大窗口 + 低成本优先
            candidates.sort(key=lambda m: (-m.context_window, m.input_cost_per_1k))

        return candidates[0]

    def list_available(self) -> List[ModelSpec]:
        return [m for m in self._models.values() if m.is_available]

    def __len__(self) -> int:
        return len(self._models)