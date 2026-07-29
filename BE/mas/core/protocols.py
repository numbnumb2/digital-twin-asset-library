"""
mas.core.protocols
===================
全系统共享的 Pydantic 数据模型 / 协议定义。
所有层级间的接口契约均在此定义，确保类型对齐。
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Callable, Dict, List, Optional, Protocol

from pydantic import BaseModel, Field, field_validator

from .enums import (
    ActionScope,
    BusTopic,
    ContextCategory,
    InitMode,
    NodeRole,
    NodeState,
    ProgressEvent,
    TaskComplexity,
    ToolTier,
    DEFAULT_TTL_SECONDS,
    DEFAULT_MAX_DEPTH,
    DEFAULT_MAX_RETRIES,
)


# =============================================================================
# 进度回调协议
# =============================================================================

class ProgressCallback(Protocol):
    """
    节点进度回调 —— 由 Shell 注入，AgentNode 在关键阶段调用。

    参数:
    - node_id:  发出事件的节点 ID
    - event:    事件类型
    - detail:   人类可读的详细描述
    - depth:    节点在树中的深度 (用于缩进显示)
    """
    def __call__(
        self,
        node_id: str,
        event: ProgressEvent,
        detail: str = "",
        depth: int = 0,
    ) -> None: ...


# =============================================================================
# 0. 基础辅助
# =============================================================================

def _new_id() -> str:
    return uuid.uuid4().hex[:12]


def _now_ts() -> float:
    return datetime.now().timestamp()


# =============================================================================
# 1. 节点配置 (NodeConfig)
# =============================================================================

class NodeConfig(BaseModel):
    """AgentNode 初始化配置 —— 统一 System / Branch"""

    node_id: str = Field(default_factory=_new_id)
    parent_id: Optional[str] = None
    role: NodeRole = NodeRole.BRANCH
    display_name: str = "Agent"

    # 任务目标
    goal: str = ""
    instructions: Optional[str] = None       # 动态注入的补充指令

    # 拓扑控制
    depth: int = 0
    max_depth: int = DEFAULT_MAX_DEPTH
    max_retries: int = DEFAULT_MAX_RETRIES

    # ★ 分支开关: False=所有任务 LOCAL 串行, True=允许 BATCH 分组+DELEGATION 分支
    enable_branching: bool = False

    # 初始化方式
    init_mode: InitMode = InitMode.DYNAMIC_INJECT
    template_ref: Optional[str] = None       # InitMode.TEMPLATE_REF 时使用

    # 工具白名单（局部工具的可用列表）
    allowed_local_tools: List[str] = Field(default_factory=list)

    # 资源预算（可选）
    budget: Optional[ResourceBudget] = None

    class Config:
        use_enum_values = False


class ResourceBudget(BaseModel):
    """节点级资源预算（可由 System 审批时下发）"""
    max_llm_calls: int = 50
    max_tool_calls: int = 20
    max_child_nodes: int = 10
    ttl_seconds: int = DEFAULT_TTL_SECONDS


# 解决前向引用
NodeConfig.model_rebuild()


# =============================================================================
# 2. 事件信封 (EventEnvelope) —— Context_bus 核心协议
# =============================================================================

class EventEnvelope(BaseModel):
    """
    全局异步事件总线上的标准数据包。
    格式: [Topic, Sender, Receiver, Correlation_ID, TTL, Payload]
    """

    event_id: str = Field(default_factory=_new_id)
    topic: BusTopic
    sender_id: str                          # 发送者 node_id
    receiver_id: Optional[str] = None       # None = 广播
    correlation_id: Optional[str] = None    # 关联请求ID（用于 Req/Resp 配对）
    ttl: int = DEFAULT_TTL_SECONDS          # 生存时间 (秒)
    timestamp: float = Field(default_factory=_now_ts)
    payload: Any = None                     # 消息体

    def is_expired(self) -> bool:
        return (_now_ts() - self.timestamp) > self.ttl

    def make_response(self, resp_topic: BusTopic, payload: Any, sender_id: str) -> "EventEnvelope":
        """基于当前请求创建响应信封"""
        return EventEnvelope(
            topic=resp_topic,
            sender_id=sender_id,
            receiver_id=self.sender_id,
            correlation_id=self.correlation_id or self.event_id,
            payload=payload,
        )


# =============================================================================
# 3. Context 条目 (ContextEntry) —— Context_branch 存储单元
# =============================================================================

class ContextEntry(BaseModel):
    """Context_branch 中的单条记录"""

    entry_id: str = Field(default_factory=_new_id)
    timestamp: float = Field(default_factory=_now_ts)
    producer_id: str
    category: ContextCategory
    content: Any
    is_high_value: bool = False              # 标记为高价值 → GC 时保留

    class Config:
        use_enum_values = False


# =============================================================================
# 4. PDDL 动作定义
# =============================================================================

class PDDLAction(BaseModel):
    """PDDL 规划中的单步动作"""

    step_id: int
    name: str                                # e.g. "spawn_agent", "call_rag", "wait_sync"
    scope: ActionScope                       # 决定上下文切片策略
    description: str = ""                    # 人类可读描述
    params: Dict[str, Any] = Field(default_factory=dict)
    preconditions: List[str] = Field(default_factory=list)
    effects: List[str] = Field(default_factory=list)
    requirements: List[str] = Field(default_factory=list)  # 该步骤需要的前置输出 (如 ["generate_questions.题目1"])
    output_schema: str = ""                  # 该步骤产出的描述 (如 "5道题目描述(不含答案)")
    timeout_seconds: int = 120               # 单步超时

    @field_validator("params", mode="before")
    @classmethod
    def _normalize_params(cls, v: Any) -> Dict[str, Any]:
        """LLM 可能返回 string 而非 dict，在此统一归一化"""
        if v is None:
            return {}
        if isinstance(v, str):
            return {"goal": v}
        if not isinstance(v, dict):
            return {"goal": str(v)}
        # 修复嵌套 args 为 string 的情况
        args = v.get("args")
        if isinstance(args, str):
            v["args"] = {"input": args}
        return v

    def describe(self) -> str:
        return f"Step {self.step_id} [{self.scope.value}]: {self.name}({self.params})"


class PDDLPlan(BaseModel):
    """完整的 PDDL 动作链"""

    plan_id: str = Field(default_factory=_new_id)
    owner_node_id: str
    complexity: TaskComplexity
    actions: List[PDDLAction]
    created_at: float = Field(default_factory=_now_ts)

    @property
    def local_actions(self) -> List[PDDLAction]:
        return [a for a in self.actions if a.scope == ActionScope.LOCAL]

    @property
    def delegation_actions(self) -> List[PDDLAction]:
        return [a for a in self.actions if a.scope == ActionScope.DELEGATION]

    @property
    def coordination_actions(self) -> List[PDDLAction]:
        return [a for a in self.actions if a.scope == ActionScope.COORDINATION]


# =============================================================================
# 5. 任务评估结果
# =============================================================================

class TaskAssessment(BaseModel):
    """The Guard —— 原子性评估结果"""

    complexity: TaskComplexity
    reasoning: str
    suggested_breakdown: Optional[List[str]] = None
    estimated_steps: int = 1


# =============================================================================
# 6. 节点注册信息 (用于 Bus 注册表)
# =============================================================================

class NodeRegistration(BaseModel):
    """节点在总线注册表中的元信息"""

    node_id: str
    parent_id: Optional[str] = None
    role: NodeRole
    display_name: str = ""
    state: NodeState = NodeState.PENDING
    goal: str = ""
    depth: int = 0
    registered_at: float = Field(default_factory=_now_ts)
    last_heartbeat: float = Field(default_factory=_now_ts)
    ttl_seconds: int = DEFAULT_TTL_SECONDS

    def is_alive(self) -> bool:
        return (_now_ts() - self.last_heartbeat) < self.ttl_seconds

    def is_terminal(self) -> bool:
        return self.state in (
            NodeState.SUCCEEDED,
            NodeState.FAILED,
            NodeState.KILLED,
            NodeState.PRUNED,
        )


# =============================================================================
# 7. 输出规范 (OutputConfig)
# =============================================================================

class OutputConfig(BaseModel):
    """节点输出规范 —— 控制最终产出的格式"""

    format: str = "text"                    # text / json / markdown / structured
    output_schema: Optional[Dict[str, Any]] = None  # 当 format=structured 时的 JSON Schema
    max_length: Optional[int] = None
    include_reasoning: bool = False          # 是否在输出中附带推理过程
    include_sources: bool = False            # 是否附带来源引用


# =============================================================================
# 8. Skills 注册条目
# =============================================================================

class SkillEntry(BaseModel):
    """Skills 静态注册表中的一条记录"""

    skill_id: str
    name: str
    description: str
    category: str = "general"               # e.g. "rag", "code", "web", "analysis"
    tool_tier: ToolTier = ToolTier.LOCAL_LIGHT
    input_output_schema: Dict[str, Any] = Field(default_factory=dict)  # 输入/输出 Schema
    class_path: Optional[str] = None        # 本地类路径映射
    endpoint: Optional[str] = None          # 远程服务端点（全局工具）
    requires_approval: bool = False          # 是否需要 System 审批


# =============================================================================
# 9. Memo 记忆条目
# =============================================================================

class MemoEntry(BaseModel):
    """Memo 落盘的长期记忆条目"""

    memo_id: str = Field(default_factory=_new_id)
    source_node_id: str
    source_topic: BusTopic
    summary: str
    raw_content: Any
    tags: List[str] = Field(default_factory=list)
    created_at: float = Field(default_factory=_now_ts)
    relevance_score: float = 0.0             # 用于检索排序


# =============================================================================
# 10. Human Gateway 请求/响应
# =============================================================================

class HumanHelpRequest(BaseModel):
    """人类干预请求"""

    request_id: str = Field(default_factory=_new_id)
    requester_node_id: str
    issue_type: str                          # e.g. "data_conflict", "ambiguity", "permission"
    description: str
    context_snapshot: Dict[str, Any] = Field(default_factory=dict)
    options: Optional[List[str]] = None      # 可供人类选择的选项
    created_at: float = Field(default_factory=_now_ts)


class HumanHelpResponse(BaseModel):
    """人类干预响应"""

    request_id: str
    decision: str                            # 人类选择的决定
    additional_instructions: Optional[str] = None
    responded_at: float = Field(default_factory=_now_ts)