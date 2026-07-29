# 命名规范参考

## Python 命名规范 (PEP 8)

### 变量和函数
- 使用小写字母，用下划线分隔: `my_variable`, `calculate_total()`
- 布尔变量以 `is_`, `has_`, `can_` 开头: `is_valid`, `has_data`
- 私有成员以单下划线开头: `_internal_state`

### 类
- 使用大驼峰: `MyClass`, `HttpRequestHandler`
- 异常类以 `Error` 结尾: `ValidationError`

### 常量
- 全大写，下划线分隔: `MAX_RETRY_COUNT`, `DEFAULT_TIMEOUT`

### 模块和包
- 短小的小写名称: `utils`, `config`, `models`
- 避免使用连字符，用下划线: `my_module.py`

## 避免的命名模式
- 单字母变量（循环计数器 `i, j, k` 除外）
- 容易混淆的名字: `l`(像1), `O`(像0)
- 缩写（除非是广泛认知的: `url`, `http`, `api`）
- 过于通用: `data`, `info`, `temp`, `result`（应具体化）
