# MAS 功能使用文档

## 一、会话管理（Session Management）

每个"会话"是一个独立的任务线程，类似聊天对话。系统支持多会话切换、历史任务恢复。

### 会话命令

| 命令 | 功能 | 示例 |
|------|------|------|
| `ss` 或 `ss list` | 列出所有会话 | 显示名称、轮次、数据量、更新时间 |
| `ss new [名称]` | 创建新会话 | `ss new DP专题学习` |
| `ss switch <序号>` | 切换到指定会话 | `ss switch 2` |
| `ss rename <新名>` | 重命名当前会话 | `ss rename 算法练习` |
| `ss delete <序号>` | 归档会话 | `ss delete 3` |
| `ss info` | 查看当前会话详情 | 显示 ID、创建时间、轮次等 |

### 自动行为

- **启动时**：自动恢复上次退出时的会话（bus 状态 + 对话历史）
- **每次任务完成**：自动保存当前会话到磁盘
- **切换会话**：保存当前 → 清空 bus → 恢复目标会话
- **退出(q)**：自动保存

### 数据目录
```
sessions/
  _index.json              ← 会话索引
  session_001/
    meta.json               ← 名称/时间/轮次
    bus_state.json           ← 总线状态快照
    history.json             ← 对话历史
```

### 使用场景

```
# 启动系统
> Resumed session: 默认会话 (turn 3, 12 bus entries)

# 执行一个任务
> 请给我一个md文件，包含dp的讲解和10道题
  (...执行中...)
  Session auto-saved.

# 开启新任务线程
> ss new 数据结构学习
  Created: 数据结构学习 (session_002)

# 切回之前的会话继续
> ss switch 1
  Switched to: 默认会话 (turn 3, 12 bus entries restored)

# 继续之前的DP任务
> 再帮我补充5道困难的题目
  (系统自动识别上下文，不需要重新描述之前的任务)
```

---

## 二、Skills 系统（认知工作流组件）

### 什么是 Skill？

Skill ≠ Tool。Tool 是"手"（执行动作），Skill 是"脑"（领域知识 + 工作流策略）。

| 维度 | Tool (工具) | Skill (技能) |
|------|-------------|-------------|
| 作用 | 执行物理动作 | 提供领域知识和规划策略 |
| 例子 | `file_writer`, `web_search` | `algorithm_tutor`, `code_reviewer` |
| 影响阶段 | 执行阶段 | **规划阶段 + 执行阶段** |

### 当前可用 Skills（8个）

| Skill ID | 类别 | 格式 | 核心能力 |
|----------|------|------|---------|
| `coder` | code | YAML | 编码、调试、文件操作 |
| `researcher` | research | YAML | 搜索、文献检索、数据整理 |
| `writer` | writing | YAML | 写作、翻译、摘要、润色 |
| `analyst` | analysis | YAML | 数据分析、统计、报告 |
| `web_searcher` | web | YAML | 联网搜索、URL收集 |
| `debugger` | code | YAML | Bug定位、调试、修复 |
| `algorithm_tutor` | education | **SKILL.md 目录** | 算法教学、出题、解答 |
| `code_reviewer` | quality | **SKILL.md 目录** | 代码审查、安全审计 |

### Skill YAML 结构

```yaml
skill_id: algorithm_tutor
name: Algorithm Tutor
category: education
description: 算法教学专家...

# ★ 认知组件（新增）
planning_guidance: |          # 指导规划器怎么组织步骤
  1. 先讲概念  2. 给方法论  3. 按难度出题  4. 写解答  5. 写文件

reasoning_patterns: |         # 指导执行器怎么思考
  - 循序渐进: Simple→Complex
  - 对比教学: 暴力法 vs 优化法

examples:                     # 参考样例
  - input: "讲解DP并出10道题"
    expected_output_structure: "概念→方法论→Easy→Medium→Hard→代码"

# 执行层
instructions: |               # 执行器 system prompt
  你是算法教学专家...

tools:                        # 允许使用的工具
  - file_writer
  - sandbox_executor

tool_usage: |                 # 工具调用格式说明
  ...
```

### 三级渐进加载

| 级别 | 时机 | 加载内容 | Token 消耗 |
|------|------|---------|-----------|
| Level 1 | 系统启动 | skill_id + description | ~30/skill |
| Level 2 | 任务匹配后 | instructions + planning_guidance | ~200-500 |
| Level 3 | 执行中按需 | examples + resources | 按需 |

### Planning Guidance 工作流程

```
用户输入: "给我讲解DP并出10道题"
    ↓
Phase 1: 意图提取 → 识别为教学任务
    ↓
Phase 4 前: _resolve_skill_template() 匹配到 algorithm_tutor
    ↓
get_planning_context() 提取:
  "1. 先讲概念  2. 给方法论  3. 按难度出题  4. 写解答  5. 写文件"
    ↓
注入 generate_plan 的 prompt 作为:
  "★★ 领域专家策略指导: ........."
    ↓
LLM 按 SOP 生成计划，不再凭空拆分
```

### 如何新增自定义 Skill

1. 在 `mas/skills/templates/` 创建 `<skill_id>.yaml`
2. 按上述 YAML 结构填写字段
3. 重启系统，自动发现并注册
4. 关键：`planning_guidance` 是最有价值的字段 — 它直接决定计划质量

---

## 三、总线持久化（Bus State Persistence）

### 自动保存

每次任务完成后，bus 状态自动保存到当前会话目录。无需手动操作。

### 通过工具查询历史

在执行过程中，Agent 可通过 `bus_query` 工具访问历史数据：

```json
// 列出所有历史快照
{"tool": "bus_query", "params": {"action": "list_snapshots"}}

// 加载某个历史快照到当前总线
{"tool": "bus_query", "params": {
  "action": "load_snapshot",
  "filepath": "bus_snapshots/bus_task_001_20260320.json",
  "prefix": "history:"
}}
```

加载后，历史数据的 key 会带 `history:` 前缀，不与当前数据冲突。

---

## 四、调试命令速查

| 命令 | 功能 |
|------|------|
| `debug on` | 开启调试模式，写日志到 `debug_output/` |
| `debug off` | 关闭调试模式 |
| `debug bus` | 查看当前 Bus 状态 |
| `debug timeline` | 查看执行时间线 |
| `debug flow` | 查看数据流 |
| `debug branches` | 列出分支日志 |
