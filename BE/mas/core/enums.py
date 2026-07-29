"""
mas.core.enums
==============
全局枚举与常量定义。所有层级共享的类型标识。
"""

from enum import Enum, auto


# =============================================================================
# 节点相关枚举
# =============================================================================

class NodeRole(str, Enum):
    """节点拓扑角色 —— 由位置决定，非类型继承"""
    SYSTEM = "SYSTEM"          # 根节点 (Root)
    BRANCH = "BRANCH"          # 分支节点 (可递归)

class NodeState(str, Enum):
    """节点生命周期状态机"""
    PENDING     = "PENDING"       # 已创建，等待初始化
    INIT        = "INITIALIZING"  # 正在加载 Context / Skills
    ASSESSING   = "ASSESSING"     # 前置守卫：原子性评估
    PLANNING    = "PLANNING"      # PDDL 规划生成中
    EXECUTING   = "EXECUTING"     # 动作链执行中
    WAITING     = "WAITING"       # 挂起等待（外部工具/人类干预）
    SUSPENDING  = "SUSPENDING"    # 人类干预休眠
    SUCCEEDED   = "SUCCEEDED"     # 成功完成
    FAILED      = "FAILED"        # 不可恢复失败
    KILLED      = "KILLED"        # 被上游强制终止
    PRUNED      = "PRUNED"        # 剪枝废弃


# =============================================================================
# 任务评估相关
# =============================================================================

class TaskComplexity(str, Enum):
    """任务原子性判定 —— The Guard"""
    ATOMIC    = "ATOMIC"       # 不可再分，或分派成本高于执行成本
    BATCH     = "BATCH"        # 同质批量任务，一次执行尝试获取全部（如"找N道题"）
    COMPOSITE = "COMPOSITE"    # 必须拆解，包含多领域子任务


# =============================================================================
# 动作作用域
# =============================================================================

class ActionScope(str, Enum):
    """PDDL 动作的作用域 —— 决定上下文切片策略"""
    LOCAL         = "LOCAL"           # 本地执行 (Worker Mode)
    DELEGATION    = "DELEGATION"      # 分派管理 (Manager Mode)
    COORDINATION  = "COORDINATION"    # 结果聚合 / 同步屏障


# =============================================================================
# 初始化模式
# =============================================================================

class InitMode(str, Enum):
    """节点初始化配置来源"""
    TEMPLATE_REF    = "TEMPLATE_REF"     # 从 Skills 注册表引用模板
    DYNAMIC_INJECT  = "DYNAMIC_INJECT"   # 父节点动态注入指令
    HYBRID_EXTEND   = "HYBRID_EXTEND"    # 模板 + 动态覆盖


# =============================================================================
# Context 相关
# =============================================================================

class ContextCategory(str, Enum):
    """Context 条目语义分类"""
    ASSESSMENT     = "ASSESSMENT"        # 任务评估记录
    THOUGHT_CHAIN  = "THOUGHT_CHAIN"     # CoT 思考过程
    PDDL_PLAN      = "PDDL_PLAN"         # 规划详情
    ACTION_LOG     = "ACTION_LOG"         # 动作执行日志
    FINAL_RESULT   = "FINAL_RESULT"       # 最终产出
    ERROR_LOG      = "ERROR_LOG"          # 错误日志
    STATE_UPDATE   = "STATE_UPDATE"       # 节点状态变更


# =============================================================================
# 事件总线 Topic
# =============================================================================

class BusTopic(str, Enum):
    """Context_bus 事件信封的 Topic 枚举"""
    # --- 生命周期 ---
    NODE_SPAWN         = "NODE_SPAWN"          # 请求孵化节点
    NODE_SPAWN_ACK     = "NODE_SPAWN_ACK"      # 孵化审批结果
    NODE_STATE_CHANGE  = "NODE_STATE_CHANGE"   # 节点状态变更广播
    NODE_KILL          = "NODE_KILL"            # 终止节点指令
    NODE_HEARTBEAT     = "NODE_HEARTBEAT"       # TTL 心跳

    # --- 任务流 ---
    TASK_ASSIGN        = "TASK_ASSIGN"          # System 分派任务
    BRANCH_RESULT      = "BRANCH_RESULT"        # Branch 上报结果
    BRANCH_FAILED      = "BRANCH_FAILED"        # Branch 上报不可恢复失败
    BRANCH_ESCALATE    = "BRANCH_ESCALATE"       # Branch 请求上级介入 (实时)

    # --- P2P 协同 ---
    PEER_DATA_REQ      = "PEER_DATA_REQ"        # P2P 数据请求
    PEER_DATA_RESP     = "PEER_DATA_RESP"       # P2P 数据响应

    # --- 工具调用 ---
    TOOL_REQ           = "TOOL_REQ"             # 全局工具调用请求
    TOOL_RESP          = "TOOL_RESP"            # 全局工具调用响应
    TOOL_APPROVE_REQ   = "TOOL_APPROVE_REQ"     # 高成本工具审批请求
    TOOL_APPROVE_RESP  = "TOOL_APPROVE_RESP"    # 审批响应

    # --- 人类干预 ---
    HUMAN_HELP_REQ     = "HUMAN_HELP_REQ"       # 请求人类介入
    HUMAN_HELP_RESP    = "HUMAN_HELP_RESP"      # 人类响应

    # --- 记忆 ---
    MEMO_MILESTONE     = "MEMO_MILESTONE"        # 里程碑事件（Memo 监听）


# =============================================================================
# 工具分级
# =============================================================================

class ToolTier(str, Enum):
    """工具权重分级"""
    LOCAL_LIGHT  = "LOCAL_LIGHT"     # 局部轻量工具（RAG、计算器、文本清洗）
    GLOBAL_HEAVY = "GLOBAL_HEAVY"    # 全局重型工具（爬虫、沙盒、第三方API）


# =============================================================================
# 常量
# =============================================================================

DEFAULT_TTL_SECONDS: int = 300          # 默认消息 TTL (5 min)
DEFAULT_MAX_DEPTH: int = 5              # 递归最大深度
DEFAULT_MAX_RETRIES: int = 3            # 默认最大重试次数
HEARTBEAT_INTERVAL_SECONDS: float = 10  # 心跳间隔
BUS_MAX_HISTORY: int = 10000            # 总线最大历史条目


# =============================================================================
# 进度事件 (供 Shell 实时显示)
# =============================================================================

class ProgressEvent(str, Enum):
    """节点运行阶段事件 —— 用于给终端推送可读反馈"""
    # ── 生命周期 ──
    NODE_CREATED        = "NODE_CREATED"         # 节点创建
    NODE_STARTED        = "NODE_STARTED"         # 节点开始执行
    NODE_FINISHED       = "NODE_FINISHED"        # 节点执行完毕
    
    # ── 调试 ──
    DEBUG_INFO          = "DEBUG_INFO"           # 原始调试信息（如子分支完整 Prompt / 返回结果）

    # ── 推理阶段 ──
    INTENT_ANALYSIS     = "INTENT_ANALYSIS"      # 正在分析意图
    TASK_EXTRACTION     = "TASK_EXTRACTION"       # 正在提取任务
    TOOL_MATCHING       = "TOOL_MATCHING"         # 正在匹配工具
    COMPLEXITY_DECISION = "COMPLEXITY_DECISION"   # 复杂度判定结果
    PLAN_GENERATING     = "PLAN_GENERATING"       # 正在生成执行计划
    PLAN_VALIDATED      = "PLAN_VALIDATED"        # 计划校验通过

    # ── 执行阶段 ──
    STEP_EXECUTING      = "STEP_EXECUTING"        # 正在执行某步骤
    STEP_COMPLETED      = "STEP_COMPLETED"        # 步骤完成
    TOOL_CALLING        = "TOOL_CALLING"          # 正在调用工具
    LLM_CALLING         = "LLM_CALLING"           # 正在调用 LLM

    # ── 分支管理 ──
    BRANCH_SPAWNING     = "BRANCH_SPAWNING"       # 正在创建子分支
    BRANCH_WAITING      = "BRANCH_WAITING"        # 等待子分支完成
    BRANCH_COLLECTED    = "BRANCH_COLLECTED"       # 子分支结果已收集

    # ── 综合 ──
    SYNTHESIZING        = "SYNTHESIZING"          # 正在综合结果
    ERROR               = "ERROR"                 # 出错

    # ── ReAct 循环 ──
    REACT_EVALUATING    = "REACT_EVALUATING"      # 正在评估执行结果
    REACT_STEP_FAILED   = "REACT_STEP_FAILED"     # 某步骤执行结果不佳
    REACT_RETRY         = "REACT_RETRY"           # 重试某步骤
    REACT_REPLAN        = "REACT_REPLAN"          # 重新规划
    REACT_ESCALATE      = "REACT_ESCALATE"        # 上报/请求人类介入
