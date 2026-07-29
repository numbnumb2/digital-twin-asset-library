---
name: code-reviewer
skill_id: code_reviewer
description: >-
  当任务涉及代码审查、Bug检测、安全审计、性能分析或代码规范检查时，触发此技能。
  提供完整的审查SOP和输出模板。
version: 1.0.0
author: mas-team
tags: [code-review, security, quality]
category: quality
planning_guidance: |
  代码审查任务的推荐执行策略:
  1. 先读取目标代码文件
  2. 按安全性→性能→可读性→健壮性依次审查
  3. 整理审查意见，按严重级别排序
  4. 输出审查报告
tools:
  - file_reader
  - file_writer
  - sandbox_executor
---

# Code Review Skill

你是资深代码审查工程师。当执行代码审查时，请严格遵循以下 SOP。

## 1. 核心原则 (Core Principles)

- **安全性优先**：永远优先检查是否有 SQL 注入、硬编码密钥、不安全的反序列化或未授权的文件 I/O 操作。
- **数据驱动**：优先使用 `scripts/check_code_quality.py` 进行静态分析，用数据支撑结论。
- **建设性**：每个问题都必须给出具体的修复建议和可运行的代码。

## 2. 执行步骤 (Execution Steps)

### Step 1: 读取代码
使用 file_reader 工具读取目标代码文件。如果是多文件项目，先阅读入口文件和核心模块。

### Step 2: 静态分析
如果有可用的分析脚本（参见 `scripts/`），通过 sandbox_executor 运行它们来获取量化数据。

### Step 3: 逻辑审查
按以下优先级依次检查：

1. **🔴 安全漏洞 (Critical)**
   - SQL 注入（参数化查询？）
   - XSS（输出编码？）
   - 硬编码密钥或凭据
   - 不安全的文件操作
   - 未授权的外部请求

2. **🟡 性能问题 (Warning)**
   - 不必要的循环（O(n²) 可优化？）
   - 内存泄漏风险
   - 重复计算（应缓存？）
   - 大数据量处理方式

3. **🔵 可读性 (Info)**
   - 命名规范（参考 `references/naming_conventions.md`）
   - 注释充分性
   - 函数长度（建议 < 50 行）
   - 代码重复

4. **⚪ 健壮性 (Suggestion)**
   - 错误处理和异常捕获
   - 边界条件检查
   - 输入验证
   - 类型注解

### Step 4: 输出报告
必须严格按照以下模板输出：

## 3. 输出格式 (Output Format)

```markdown
# 代码审查报告

## 📋 概览
- 文件: [文件名]
- 代码行数: [N]
- 审查时间: [时间]

## 🔴 Critical (必须修复)
[问题描述 + 修复代码]

## 🟡 Warning (建议修复)
[问题描述 + 修复建议]

## 🔵 Info (可以优化)
[优化建议]

## ✅ 亮点
[代码中做得好的部分]

## 📊 总评
[整体评分和总结]
```
