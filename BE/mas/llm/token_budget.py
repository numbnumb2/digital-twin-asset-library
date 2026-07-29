"""
mas.llm.token_budget
=====================
Token 预算管理器 —— 上下文窗口的量化控制。

核心职责:
1. Token 估算：估算文本/结构化数据的 token 数
2. 预算追踪：追踪单节点/全局的 token 消耗
3. 上下文预算评估：判断一个任务是否会撑爆上下文窗口
4. 分块策略建议：当任务过大时，计算最优分块方案

这是 Reasoning 做"真原子性"评估的核心依赖。
"""

from __future__ import annotations

import logging
import math
import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

from .models import ModelSpec


# =============================================================================
# Token 估算器
# =============================================================================

class TokenEstimator:
    """
    Token 数量估算器。

    策略:
    - 英文: ~4 chars/token (GPT-style BPE)
    - 中文: ~1.5 chars/token
    - 结构化数据 (JSON/Schema): 实际字符数 * 1.3 (键名开销)
    - 图片: 每张按固定 token 开销估算 (取决于分辨率)
    - 工具调用: 每次 ~500 tokens (schema + result)
    """

    # 每类数据的 token 估算系数
    CHARS_PER_TOKEN_EN = 4.0
    CHARS_PER_TOKEN_ZH = 1.5
    CHARS_PER_TOKEN_CODE = 3.5
    STRUCTURED_DATA_OVERHEAD = 1.3      # JSON 结构开销
    IMAGE_TOKENS_LOW_RES = 85           # 低分辨率图片
    IMAGE_TOKENS_HIGH_RES = 1600        # 高分辨率图片 (按 tile 计)
    TOOL_CALL_OVERHEAD = 500            # 单次工具调用的 token 开销
    SYSTEM_PROMPT_BASE = 800            # 基础系统提示词

    @staticmethod
    def estimate_text(text: str) -> int:
        """估算文本的 token 数（自动检测语言）"""
        if not text:
            return 0

        # 统计中文字符比例
        zh_chars = len(re.findall(r'[\u4e00-\u9fff]', text))
        total_chars = len(text)

        if total_chars == 0:
            return 0

        zh_ratio = zh_chars / total_chars

        if zh_ratio > 0.3:
            # 中文为主
            return int(total_chars / TokenEstimator.CHARS_PER_TOKEN_ZH)
        else:
            # 英文为主
            return int(total_chars / TokenEstimator.CHARS_PER_TOKEN_EN)

    @staticmethod
    def estimate_structured(data: Any) -> int:
        """估算结构化数据 (dict/list) 的 token 数"""
        text = str(data)
        base = TokenEstimator.estimate_text(text)
        return int(base * TokenEstimator.STRUCTURED_DATA_OVERHEAD)

    @staticmethod
    def estimate_images(count: int, high_res: bool = False) -> int:
        """估算图片的 token 开销"""
        per_image = (
            TokenEstimator.IMAGE_TOKENS_HIGH_RES
            if high_res
            else TokenEstimator.IMAGE_TOKENS_LOW_RES
        )
        return count * per_image

    @staticmethod
    def estimate_tool_calls(count: int) -> int:
        """估算工具调用的 token 开销"""
        return count * TokenEstimator.TOOL_CALL_OVERHEAD

    @staticmethod
    def estimate_task_context(
        system_prompt: str,
        goal: str,
        instructions: str = "",
        existing_context_tokens: int = 0,
    ) -> int:
        """估算任务执行前的基础上下文消耗"""
        total = TokenEstimator.SYSTEM_PROMPT_BASE
        total += TokenEstimator.estimate_text(system_prompt)
        total += TokenEstimator.estimate_text(goal)
        total += TokenEstimator.estimate_text(instructions)
        total += existing_context_tokens
        return total


# =============================================================================
# 上下文预算评估结果
# =============================================================================

@dataclass
class ContextBudgetReport:
    """
    上下文预算评估报告。
    Reasoning 的 The Guard 用此判断任务是否会撑爆上下文。
    """

    model_id: str
    model_usable_window: int              # 模型有效可用窗口

    # --- 消耗估算 ---
    base_context_tokens: int              # 基础上下文 (system prompt + goal + instructions)
    estimated_per_item_tokens: int        # 每个"工作单元"的 token 消耗
    estimated_total_items: int            # 预计总工作单元数
    estimated_accumulation_tokens: int    # 累积输出的 token 估算
    estimated_tool_overhead_tokens: int   # 工具调用开销

    # --- 汇总 ---
    estimated_total_tokens: int = 0       # 预计总消耗
    remaining_budget: int = 0             # 剩余预算
    utilization_ratio: float = 0.0        # 利用率 (0~1+, >1 = 爆了)

    # --- 判定 ---
    fits_in_context: bool = True          # 是否能塞进单次上下文
    needs_chunking: bool = False          # 是否需要分块
    recommended_chunk_size: int = 0       # 建议每块的工作单元数
    recommended_chunk_count: int = 0      # 建议分成几块
    overflow_ratio: float = 0.0           # 超出比例

    # --- 验证回传策略 ---
    needs_dedup_validation: bool = False  # 是否需要上层去重验证
    validation_description: str = ""      # 验证逻辑描述

    def __post_init__(self):
        self.estimated_total_tokens = (
            self.base_context_tokens
            + self.estimated_accumulation_tokens
            + self.estimated_tool_overhead_tokens
        )
        self.remaining_budget = self.model_usable_window - self.estimated_total_tokens
        self.utilization_ratio = (
            self.estimated_total_tokens / self.model_usable_window
            if self.model_usable_window > 0 else float('inf')
        )
        self.fits_in_context = self.utilization_ratio <= 1.0
        self.overflow_ratio = max(0, self.utilization_ratio - 1.0)

        if not self.fits_in_context:
            self.needs_chunking = True
            self._compute_chunking()

    def _compute_chunking(self):
        """计算分块策略"""
        if self.estimated_per_item_tokens <= 0 or self.estimated_total_items <= 0:
            return

        # 计算单块内可容纳的最大工作单元数
        # 可用空间 = usable_window - base_context - 裕量
        available_for_items = (
            self.model_usable_window
            - self.base_context_tokens
            - int(self.model_usable_window * 0.1)  # 额外 10% 裕量
        )
        # 每个 item 的全成本 = per_item_tokens + 工具开销均摊
        per_item_full_cost = (
            self.estimated_per_item_tokens
            + (self.estimated_tool_overhead_tokens // max(self.estimated_total_items, 1))
        )

        if per_item_full_cost <= 0:
            return

        max_items_per_chunk = max(1, available_for_items // per_item_full_cost)

        # 不要让 chunk 太大，保持安全 —— 最多用 60% 的理论上限
        safe_items_per_chunk = max(1, int(max_items_per_chunk * 0.6))

        self.recommended_chunk_size = safe_items_per_chunk
        self.recommended_chunk_count = math.ceil(
            self.estimated_total_items / safe_items_per_chunk
        )


# =============================================================================
# 上下文预算评估器
# =============================================================================

class ContextBudgetEvaluator:
    """
    上下文预算评估器。

    核心方法: evaluate()
    输入: 任务描述 + 模型规格 + 任务量化参数
    输出: ContextBudgetReport

    这是 Reasoning "真原子性" 判断的基石。
    """

    def __init__(self):
        self._estimator = TokenEstimator()
        self._logger = logging.getLogger("ContextBudgetEvaluator")

    def evaluate(
        self,
        model: ModelSpec,
        goal: str,
        system_prompt: str = "",
        instructions: str = "",
        existing_context_tokens: int = 0,

        # --- 任务量化参数 (关键) ---
        total_items: int = 1,              # 总工作单元数 (e.g. 50张图片)
        per_item_output_tokens: int = 200, # 每个单元的输出 token (e.g. 图片URL+描述)
        per_item_input_tokens: int = 0,    # 每个单元的输入 token (e.g. RAG文档)
        tool_calls_per_item: int = 1,      # 每个单元需要的工具调用次数
        accumulation_strategy: str = "linear",  # linear / constant

        # --- 验证需求 ---
        needs_dedup: bool = False,
        dedup_description: str = "",
    ) -> ContextBudgetReport:
        """
        评估任务是否能在单次上下文中完成。

        accumulation_strategy:
        - "linear": 累积输出随 item 数线性增长 (e.g. 收集50张图片，每张结果留在上下文中)
        - "constant": 输出不累积 (e.g. 每步独立，覆盖上一步)
        """

        # 1. 基础上下文消耗
        base_tokens = self._estimator.estimate_task_context(
            system_prompt, goal, instructions, existing_context_tokens
        )

        # 2. 每个工作单元的 token 估算
        per_item_tokens = per_item_output_tokens + per_item_input_tokens

        # 3. 累积输出估算
        if accumulation_strategy == "linear":
            # 关键：线性累积 —— 这是上下文爆炸的根源
            # 处理到第 N 个 item 时，上下文中已有 N-1 个 item 的结果
            # 总累积 ≈ total_items * per_item_output_tokens
            accumulation_tokens = total_items * per_item_output_tokens
        elif accumulation_strategy == "constant":
            accumulation_tokens = per_item_output_tokens
        else:
            accumulation_tokens = total_items * per_item_output_tokens

        # 4. 工具调用开销
        tool_tokens = self._estimator.estimate_tool_calls(
            total_items * tool_calls_per_item
        )

        # 5. 构建报告
        report = ContextBudgetReport(
            model_id=model.model_id,
            model_usable_window=model.usable_window,
            base_context_tokens=base_tokens,
            estimated_per_item_tokens=per_item_tokens,
            estimated_total_items=total_items,
            estimated_accumulation_tokens=accumulation_tokens,
            estimated_tool_overhead_tokens=tool_tokens,
            needs_dedup_validation=needs_dedup,
            validation_description=dedup_description,
        )

        self._logger.debug(
            f"Budget evaluation: model={model.model_id} "
            f"items={total_items} utilization={report.utilization_ratio:.2f} "
            f"fits={report.fits_in_context} "
            f"chunk_size={report.recommended_chunk_size}"
        )

        return report


# =============================================================================
# 节点级 Token 消耗追踪
# =============================================================================

@dataclass
class TokenUsageRecord:
    """单次 LLM 调用的 token 使用记录"""
    model_id: str
    input_tokens: int
    output_tokens: int
    total_tokens: int
    estimated_cost: float = 0.0


@dataclass
class NodeTokenBudget:
    """
    节点级 token 预算追踪器。
    每个 AgentNode 持有一个，追踪该节点的累计消耗。
    """

    max_input_tokens: int = 500_000        # 节点总输入上限
    max_output_tokens: int = 100_000       # 节点总输出上限
    max_total_cost: float = 1.0            # 节点总成本上限 ($)

    # 累计消耗
    used_input_tokens: int = 0
    used_output_tokens: int = 0
    total_cost: float = 0.0
    call_count: int = 0
    history: List[TokenUsageRecord] = field(default_factory=list)

    def record(self, usage: TokenUsageRecord) -> None:
        """记录一次 LLM 调用"""
        self.used_input_tokens += usage.input_tokens
        self.used_output_tokens += usage.output_tokens
        self.total_cost += usage.estimated_cost
        self.call_count += 1
        self.history.append(usage)

    @property
    def remaining_input(self) -> int:
        return max(0, self.max_input_tokens - self.used_input_tokens)

    @property
    def remaining_output(self) -> int:
        return max(0, self.max_output_tokens - self.used_output_tokens)

    @property
    def remaining_cost(self) -> float:
        return max(0, self.max_total_cost - self.total_cost)

    def is_exhausted(self) -> bool:
        """预算是否已耗尽"""
        return (
            self.remaining_input <= 0
            or self.remaining_output <= 0
            or self.remaining_cost <= 0
        )

    def summary(self) -> Dict[str, Any]:
        return {
            "calls": self.call_count,
            "input_tokens": f"{self.used_input_tokens}/{self.max_input_tokens}",
            "output_tokens": f"{self.used_output_tokens}/{self.max_output_tokens}",
            "cost": f"${self.total_cost:.4f}/${self.max_total_cost:.2f}",
        }