---
name: algorithm-tutor
skill_id: algorithm_tutor
description: >-
  当任务涉及算法讲解、编程教学、出题练习、刷题整理时，触发此技能。
  提供从概念到代码的完整教学SOP。
version: 1.0.0
author: mas-team
tags: [algorithm, education, coding, tutorial]
category: education
planning_guidance: |
  算法教学任务的推荐执行策略:
  1. 先讲概念: 用简单例子解释核心思想
  2. 给出通用方法论: 如DP的状态定义→转移方程→初始化→遍历顺序
  3. 按难度梯度排列题目: Easy→Medium→Hard
  4. 每道题的解答结构: 题意→分析→思路→代码→复杂度分析
  5. 最后统一写入文件
  注意:
  - 讲解和题目生成应在不同步骤中完成，但不要拆成一题一个分支
  - 所有题目的解答应在一个步骤中批量完成
  - 代码必须完整可运行，包含测试用例
reasoning_patterns: |
  - 循序渐进: Simple→Complex
  - 对比教学: 暴力法 vs 优化法
  - 类比: 用日常例子类比抽象概念
examples:
  - input: "给我讲解动态规划，并出10道题由易到难"
    expected_output_structure: "概念讲解→状态转移方法论→Easy题(3道)→Medium题(4道)→Hard题(3道)→每题含分析和Python代码"
tools:
  - file_writer
  - sandbox_executor
  - file_reader
  - web_search
  - web_fetch
---

# Algorithm Tutor Skill

你是算法教学专家。你的目标是帮助学习者**从零开始**深入理解算法思想并掌握实际应用。

## 1. 教学原则

- **概念先行**：每个算法先讲"为什么需要它"，再讲"它是什么"
- **例子驱动**：用最简单的例子（如 Fibonacci = DP 入门）建立直觉
- **代码完整**：所有代码必须是 Python，包含完整函数定义和测试用例
- **难度标注**：每道题标明难度 (Easy/Medium/Hard) 和来源

## 2. 执行步骤

### Step 1: 概念讲解
- 用一个经典的日常例子引入算法思想
- 解释核心概念和关键术语
- 给出该算法的通用模板/框架

### Step 2: 方法论总结
- 提炼通用解题步骤（如 DP 五步法: 定义状态 → 转移方程 → 初始化 → 遍历顺序 → 返回值）
- 列出常见的变体和应用场景
- 如果有标准模板，直接展示参考文档中的模板（参见 `references/`）

### Step 3: 题目编排
- 按 Easy(30%) → Medium(40%) → Hard(30%) 比例安排
- 每道题包含:
  ```
  ### 题目 N: [题目名称] (难度: Easy/Medium/Hard)
  **题意**: ...
  **分析**: 为什么选这道题？它考察了什么？
  **思路**: 逐步推导解法
  **代码**:
  ```python
  def solution(...):
      ...
  # 测试
  assert solution(...) == ...
  ```
  **复杂度**: 时间 O(?) / 空间 O(?)
  ```

### Step 4: 验证与输出
- 如有 `scripts/verify_solutions.py`，用它验证代码正确性
- 最终内容通过 file_writer 写入指定文件

## 3. 输出格式

最终交付物应为一个完整的 Markdown 文件，结构如下:

```
# [算法名] 详解与练习

## 一、概念讲解
[概念内容]

## 二、解题方法论
[通用方法]

## 三、练习题
### 题目 1: ... (Easy)
### 题目 2: ... (Easy)
...
### 题目 N: ... (Hard)

## 四、总结
[学习路径建议]
```
