# MAS (Multi-Agent System) 架构设计文档

本文档描述了当前多智能体系统（MAS）的整体架构、核心组件以及内部执行流程。该系统旨在提供一个高度动态、异步协作且支持人类干预（Human-in-the-Loop）的 LLM 原生多代理控制平台。

---

## 1. 核心目录结构

系统按照职责进行了严格的层级划分，采用“总线（ContextBus）”与“计算节点（AgentNode）”分离的模式：

```text
mas/
├── __init__.py                  # 包入口
├── cli/                         # Shell 与用户交互层
│   └── shell.py                 # 终端控制台、命令解析与Human交互呈现
├── config/                      # 配置管理层
│   └── config_manager.py        # 加载 yaml 配置 (LLM模型、MCP工具等)
├── context/                     # 上下文与总线层 (神经中枢)
│   ├── context_bus.py           # 全局异步事件总线 (Pub/Sub & Task Wall)
│   └── context_branch.py        # 节点局部私有工作区 (隔离上下文)
├── core/                        # 核心协议层
│   ├── enums.py                 # 全局枚举 (NodeRole, NodeState, BusTopic)
│   └── protocols.py             # Pydantic 核心数据模型 (NodeConfig, EventEnvelope, 等)
├── gateway/                     # 人类干预网关
│   └── human_gateway.py         # 异步队列化的人类求助接口 (HumanGateway)
├── llm/                         # LLM 调用层
│   ├── client.py                # 统一 LLM 客户端 (含 Native Tool Calling & 缓存逻辑)
│   ├── models.py                # 模型注册表 (基于 models.yaml)
│   └── token_budget.py          # Token 预算治理与滑动窗口压缩
├── memory/                      # 记忆层
│   └── memo.py                  # 长期记忆沉淀与检索 (预留)
├── node/                        # 统一计算节点 (大脑的载体)
│   └── agent_node.py            # AgentNode 核心类 (System(主代理) / Branch(子分支) 共用逻辑)
├── orchestrator/                # 运行时编排 (总控)
│   └── runtime.py               # MASRuntime (初始化全局组件、启动进程、分配任务)
├── reasoning/                   # 认知推理引擎 (大脑的思考)
│   └── engine.py                # ReasoningEngine (LLM 提示词组装、PDDL计划生成、状态追踪)
├── skills/                      # 智能体能力层 (身份与技能)
│   ├── registry.py              # 技能解析与加载
│   └── templates/               # YAML 格式的角色能力描述与提示词模板
└── tools/                       # 工具层
    ├── base.py                  # 局部工具基类
    ├── local/                   # 内置本地工具 (File I/O, Web Search, 等)
    └── global_tools.py          # 全局/远程重型工具 (TCP连接等)
```

---

## 2. 核心架构设计

系统采用 **“星型黑板模型”**，所有的智能体节点互不直接通信，而是通过 **ContextBus（全局事件总线）** 进行解耦交互。

### 2.1 整体拓扑图

```mermaid
graph TD
    User([User Shell]) -->|1. Submit Goal| Runtime(Orchestrator: Runtime)
    Runtime -->|2. Create Root Node| SystemNode[AgentNode (Role: SYSTEM)]
    
    subgraph Multi-Agent Environment
        SystemNode -.->|Dispatch| BranchA[AgentNode (Role: BRANCH)]
        SystemNode -.->|Dispatch| BranchB[AgentNode (Role: BRANCH)]
        
        SystemNode <==> |Subscribe / Publish| ContextBus[(Context Bus & Task Wall)]
        BranchA <==> |Subscribe / Publish| ContextBus
        BranchB <==> |Subscribe / Publish| ContextBus
    end
    
    ContextBus <==> HumanGateway(Human Gateway)
    HumanGateway -.->|Interrupt & Ask| User

    SystemNode --> ReasoningEngine(Reasoning Engine)
    SystemNode --> LocalTools[Local Tools / MCP Tools]
    SystemNode --> LLMClient(LLM Client)
```

### 2.2 核心组件说明

1. **ContextBus (事件总线与全局黑板)**
   - **Pub/Sub 事件流**：节点通过发送 `EventEnvelope` 广播自己的状态变更（如“任务完成”、“节点死亡”）。
   - **全局 Task Wall**：所有节点将最终结果（如 `_output`、解析出的 `tasks`）贴在任务墙上，供兄弟节点互相查阅（通过前缀索引和 `bus_query` 工具）。
   
2. **AgentNode (统一代理节点)**
   - 系统只有一种节点实体，通过 `NodeRole` (SYSTEM / BRANCH) 区分。
   - 控制节点的生命周期，管理局域沙盒（ContextBranch），调用推力引擎驱动执行步骤，处理异常并响应总线事件。

3. **ReasoningEngine (认知推理引擎)**
   - 脱离总线逻辑的纯推理函数库，负责：Prompt 构建、LLM 通信、Token 监控过滤。
   - 实现 **Sliding Window CoT (滑动窗口思维链)**，以 LSTM 风格将历史总结与最新步骤自然融合。

4. **HumanGateway (人类网关)**
   - 彻底异步化的阻塞请求代理：当某节点调用 `human_ask` 工具时，网关拦截请求并推入终端，暂停该节点执行，但**不阻塞**其他平行的 AgentNode 工作。人类终端答复后，将结果返回给被阻塞节点继续运作。

---

## 3. AgentNode 的“七阶段执行模型”

每个代理节点内部均严格遵守 **7 阶段流程**（含 PDDL 动态规划）。这保证了哪怕是微小目标，也能被正确验证、安全执行，并具备重试或寻求帮助的机会。

```mermaid
stateDiagram-v2
    [*] --> Phase1: Extract Intents
    
    Phase1: 1. 意图拆解与评估 (assess_task)
    Phase1 --> Phase2: Extract Requirements
    
    Phase2: 2. 全局约束提取 (assess_task合并阶段)
    Phase2 --> Phase3: Judge Atomicity
    
    Phase3: 3. 物理原子性判定
    Phase3 --> Phase4: Generate Plan 
    note right of Phase3: 是原子任务进入Phase4\n是复合任务则派生Child Branch
    
    Phase4: 4. PDDL计划生成 (plan_research)
    Phase4 --> Phase5: Review Plan
    
    Phase5: 5. 计划的三重审查 (格式/依赖/逻辑)
    Phase5 --> Phase6: 执行循环
    note right of Phase5: 如果审查不通过，触发重新规划
    
    state Phase6 {
        direction LR
        RewritePrompt(组装Prompt & 注入环境) --> ExecTool(Native Function Call)
        ExecTool --> CoT(LSTM融合执行记忆)
        CoT --> RewritePrompt: 多轮迭代
        CoT --> Finish: 判定任务完成
        
        ExecTool --> HumanAsk(超时或需帮助)
        HumanAsk --> NeedsHuman: 挂机等待
    }
    
    Phase6 --> Phase7: Synthesize Result (上传Bus)
    Phase7 --> [*]
```

### 阶段详解：
1. **意图拆解与要求提取**：将含糊的用户输入拆解为具象化的 N 个目标，并提取绝对不能打破的规则。
2. **原子性判断**：判断当前被分配的目标是否需要“并行/派生”出去。如果是，向 Runtime 申请创建子节点；否则自己在本地执行。
3. **Generate Plan (计划生成)**：基于已知能力，拆解物理操作的顺序。
4. **Review Plan (逻辑自查)**：核验生成的计划是安全、可行且逻辑连贯的。避免在实际执行中遭遇低级语法错误或时序错误（通过 `review_plan`）。
5. **Execute (单步执行闭环)**：
   - 采用大模型**原生 Function Calling**。
   - **滑动窗口记忆（LSTM模式）**：放弃叠加式的长对话堆积。每调用一步，LLM 生成「对历史与本次行为结果的**完全重写总结**」替换上一轮摘要，将总 Token 控制在健康极低水平，彻底杜绝后期遗忘问题。
   - **异常上报**：遇到无法越过的通信障碍或认知空白，主动调用 `human_ask` 进入网挂起挂断状态（NEEDS_HUMAN）。

---

## 4. 关键交互流程流转时序

### 4.1 任务多分支并行流转

```mermaid
sequenceDiagram
    participant S as System Root Node
    participant Bus as Context Bus
    participant B1 as Branch 1 (Task A)
    participant B2 as Branch 2 (Task B)

    S->>S: 判定存在 2 个子任务
    S->>Bus: 发布 Task A, Task B 定义
    S->>S: spawn (Branch 1)
    S->>S: spawn (Branch 2)
    
    note over B1, B2: 异步并发执行
    
    B1->>B1: Execute Steps...
    B1->>Bus: post result "branch_1:_output"
    
    B2->>B2: Execute Steps...
    B2->>Bus: post result "branch_2:_output"
    
    Bus-->>S: 轮询并捕获分支完成事件
    S->>S: 综合 B1 和 B2 的产出写最终报告
```

### 4.2 Human-in-the-loop 人类请求链路

```mermaid
sequenceDiagram
    participant LLM as Agent Node LLM
    participant Tool as human_ask Tool
    participant Bus as Context Bus
    participant HW as Human Gateway
    participant Shell as CLI Shell / User
    
    LLM->>Tool: JSON {"question": "Base URL是什么?"}
    Tool->>Bus: Publish HHR (Human Help Request)
    note over Tool: await asyncio.Event (阻塞挂机)
    
    Bus->>HW: HHR Event
    HW->>HW: 加入挂起队列
    
    Shell->>HW: get_next_request()
    HW-->>Shell: HHR 实体
    Shell-->>User: (终端红字提示) Agent 卡住了，寻求帮助！
    User->>Shell: 输入："172.0.0.1:8000"
    
    Shell->>HW: gateway.submit_response()
    HW->>Bus: Publish HHR_RESPONSE
    Bus->>Tool: Wake up from Event!
    
    Tool-->>LLM: Return text "172.0.0.1:8000"
    LLM->>LLM: 融合进入上下文，继续执行任务
```

---

## 5. Token 与成本监控设计

1. **预算制 (Token Budget)**：每个 Node 有自己的 Token Budget 账户（`NodeTokenBudget`），限制输入与输出上限。
2. **文本洗练 (Output Cleaning)**：内置基于快速小模型（如 Qwen-Flash 等）的内容浓缩钩子。如果总线上拉取到的内容过多（如爬取的网页长达40k字），通过 `clean_executor_output` 进行摘要截断后再灌入主 LLM 的 Context。
3. **原生工具集成**：取消将工具文档大段明文注入用户的 Prompt 框架，而是使用 OpenAI Schema 标准直接通过 API 推送，极大降低 System Prompt 体积，防止 Context 失焦。

---

## 6. 系统可拓展性指南

- **添加新技能 (Skills)**: 将定义推入 `mas/skills/templates/xxxx.yaml` 即可。模型支持自动角色挂载。
- **添加本地新工具**: 继承 `BaseLocalTool`，并在 `mas/tools/local` 目录下实现 `execute()` 以及 `get_schema()`，随后在 `LocalToolFactory` 中注册。
- **接入远程 MCP 服务**: 在 `mas/config/mcp_servers.yaml` 配置 stdio 服务进程即可被全局接入，代理随时可以调用这些第三方工具链扩写自己的能力边界。
