"""
代码质量检查脚本
用于 code-reviewer skill 的静态分析辅助。
通过 sandbox_executor 调用。

用法: python check_code_quality.py <file_path>
"""
import sys
import re
from pathlib import Path


def check_file(filepath: str) -> dict:
    """对单个文件进行基础质量检查"""
    path = Path(filepath)
    if not path.exists():
        return {"error": f"File not found: {filepath}"}
    
    content = path.read_text(encoding="utf-8", errors="replace")
    lines = content.split("\n")
    
    issues = []
    stats = {
        "total_lines": len(lines),
        "blank_lines": sum(1 for l in lines if not l.strip()),
        "comment_lines": sum(1 for l in lines if l.strip().startswith("#")),
        "max_line_length": max((len(l) for l in lines), default=0),
        "functions": 0,
        "classes": 0,
    }
    
    for i, line in enumerate(lines, 1):
        stripped = line.strip()
        
        # 统计
        if stripped.startswith("def "):
            stats["functions"] += 1
        elif stripped.startswith("class "):
            stats["classes"] += 1
        
        # 安全检查
        if re.search(r'(password|secret|api_key|token)\s*=\s*["\']', stripped, re.I):
            issues.append({"line": i, "severity": "CRITICAL", "msg": "可能的硬编码凭据"})
        
        if "eval(" in stripped or "exec(" in stripped:
            issues.append({"line": i, "severity": "CRITICAL", "msg": "使用了 eval/exec，存在代码注入风险"})
        
        if re.search(r'open\(.+["\']w', stripped) and "with" not in stripped:
            issues.append({"line": i, "severity": "WARNING", "msg": "文件操作未使用 with 语句"})
        
        # 代码规范
        if len(line) > 120:
            issues.append({"line": i, "severity": "INFO", "msg": f"行过长: {len(line)} 字符"})
        
        if stripped.startswith("except:") or stripped.startswith("except Exception:"):
            issues.append({"line": i, "severity": "WARNING", "msg": "过宽的异常捕获"})
    
    return {"stats": stats, "issues": issues, "issue_count": len(issues)}


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("用法: python check_code_quality.py <file_path>")
        sys.exit(1)
    
    import json
    result = check_file(sys.argv[1])
    print(json.dumps(result, ensure_ascii=False, indent=2))
