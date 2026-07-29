"""
sandbox_executor — 本地沙盒代码执行器 (Local Tool)

在子进程中安全执行 Python 代码片段，捕获 stdout/stderr。
支持超时控制、输出截断和基础安全限制。
"""
from __future__ import annotations

import asyncio
import logging
import sys
import tempfile
import os
from typing import Any, Dict

from mas.tools.base import BaseTool


class SandboxExecutor(BaseTool):
    """
    沙盒代码执行器 — 在隔离子进程中执行 Python 代码。

    参数:
      - code: str — 待执行的 Python 代码
      - timeout: int — 超时秒数 (默认 30)

    返回:
      - stdout: str — 标准输出
      - stderr: str — 标准错误
      - returncode: int — 进程退出码
    """

    tool_id = "sandbox_executor"
    tool_name = "Sandbox Code Executor"
    description = "在隔离沙盒中执行 Python 代码片段，返回 stdout/stderr。"

    _MAX_OUTPUT_LEN = 8000  # 最大输出字符数

    async def execute(self, params: Dict[str, Any]) -> Any:
        code = params.get("code", "")
        timeout = min(params.get("timeout", 30), 60)  # 最多 60 秒

        if not code or not code.strip():
            return {"error": "代码为空", "stdout": "", "stderr": "", "returncode": -1}

        self._logger.info(f"执行代码 ({len(code)} chars, timeout={timeout}s)")

        # 将代码写入临时文件执行，避免命令行注入
        try:
            with tempfile.NamedTemporaryFile(
                mode="w", suffix=".py", delete=False, encoding="utf-8"
            ) as f:
                f.write(code)
                tmp_path = f.name
        except Exception as e:
            return {"error": f"写入临时文件失败: {e}", "stdout": "", "stderr": "", "returncode": -1}

        try:
            process = await asyncio.create_subprocess_exec(
                sys.executable, tmp_path,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE,
                # 限制环境: 不继承所有环境变量中的敏感信息
                env={
                    "PATH": os.environ.get("PATH", ""),
                    "PYTHONPATH": os.environ.get("PYTHONPATH", ""),
                    "PYTHONIOENCODING": "utf-8",
                    "LANG": "en_US.UTF-8",
                    # Windows 兼容
                    "SYSTEMROOT": os.environ.get("SYSTEMROOT", ""),
                    "TEMP": os.environ.get("TEMP", tempfile.gettempdir()),
                    "TMP": os.environ.get("TMP", tempfile.gettempdir()),
                },
            )

            try:
                stdout_bytes, stderr_bytes = await asyncio.wait_for(
                    process.communicate(), timeout=timeout
                )
            except asyncio.TimeoutError:
                process.kill()
                await process.wait()
                return {
                    "error": f"执行超时 ({timeout}s)",
                    "stdout": "",
                    "stderr": f"Process killed after {timeout}s timeout",
                    "returncode": -9,
                }

            stdout = stdout_bytes.decode("utf-8", errors="replace")
            stderr = stderr_bytes.decode("utf-8", errors="replace")

            # 截断过长输出
            if len(stdout) > self._MAX_OUTPUT_LEN:
                stdout = stdout[:self._MAX_OUTPUT_LEN] + f"\n... (truncated, total {len(stdout_bytes)} bytes)"
            if len(stderr) > self._MAX_OUTPUT_LEN:
                stderr = stderr[:self._MAX_OUTPUT_LEN] + f"\n... (truncated, total {len(stderr_bytes)} bytes)"

            returncode = process.returncode

            if returncode != 0:
                self._logger.warning(f"代码执行失败 (returncode={returncode}): {stderr[:200]}")
            else:
                self._logger.info(f"代码执行成功 (stdout: {len(stdout)} chars)")

            return {
                "stdout": stdout,
                "stderr": stderr,
                "returncode": returncode,
            }

        except Exception as e:
            self._logger.error(f"沙盒执行异常: {e}")
            return {"error": str(e), "stdout": "", "stderr": "", "returncode": -1}
        finally:
            # 清理临时文件
            try:
                os.unlink(tmp_path)
            except Exception:
                pass
