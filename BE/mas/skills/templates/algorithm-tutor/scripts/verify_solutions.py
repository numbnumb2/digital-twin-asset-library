"""
验证算法解答正确性的辅助脚本。
通过 sandbox_executor 调用。

用法: 将代码段和测试用例传入，自动执行并报告结果。
"""
import sys
import traceback


def verify_code(code_str: str) -> dict:
    """执行代码并捕获结果"""
    result = {"success": False, "output": "", "error": ""}
    try:
        # 创建隔离命名空间
        namespace = {}
        exec(code_str, namespace)
        result["success"] = True
        result["output"] = "代码执行成功，所有断言通过。"
    except AssertionError as e:
        result["error"] = f"断言失败: {e}"
    except Exception as e:
        result["error"] = f"{type(e).__name__}: {e}\n{traceback.format_exc()}"
    return result


if __name__ == "__main__":
    import json
    if len(sys.argv) > 1:
        code_file = sys.argv[1]
        with open(code_file, "r", encoding="utf-8") as f:
            code = f.read()
    else:
        code = sys.stdin.read()
    
    print(json.dumps(verify_code(code), ensure_ascii=False, indent=2))
