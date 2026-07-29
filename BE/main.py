"""
mas.main
=========
MAS 系统入口点。

启动模式:
  python -m mas.main              → 交互式 Shell (默认)
  python -m mas.main --headless   → 无头模式 (直接执行任务)
  python -m mas.main --debug      → 调试模式 (详细日志)
"""

import asyncio
import sys

from mas.cli.shell import run_shell


def main() -> None:
    """MAS 入口点"""
    # 强制 Windows Console 使用 UTF-8 防止 gbk 编码错误
    import io
    if isinstance(sys.stdout, io.TextIOWrapper) and sys.stdout.encoding.lower() != 'utf-8':
        try:
            sys.stdout.reconfigure(encoding='utf-8')
        except Exception:
            pass
    if isinstance(sys.stdin, io.TextIOWrapper) and sys.stdin.encoding.lower() != 'utf-8':
        try:
            sys.stdin.reconfigure(encoding='utf-8')
        except Exception:
            pass

    log_level = "WARNING"
    max_depth = 5

    # 简单参数解析
    args = sys.argv[1:]
    if "--debug" in args:
        log_level = "DEBUG"
        args.remove("--debug")
    elif "--verbose" in args or "-v" in args:
        log_level = "INFO"
        if "--verbose" in args:
            args.remove("--verbose")
        if "-v" in args:
            args.remove("-v")

    for i, a in enumerate(args):
        if a == "--depth" and i + 1 < len(args):
            try:
                max_depth = int(args[i + 1])
            except ValueError:
                pass

    asyncio.run(run_shell(max_depth=max_depth, log_level=log_level))


if __name__ == "__main__":
    main()