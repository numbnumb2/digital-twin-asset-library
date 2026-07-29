"""file_io — 文件读写工具"""
from __future__ import annotations
import asyncio
import os
from pathlib import Path
from typing import Any, Dict, Optional, TYPE_CHECKING
from mas.tools.base import BaseTool

if TYPE_CHECKING:
    from mas.context.context_bus import ContextBus

# 默认输出目录 (相对于工作目录)
_OUTPUT_DIR = Path(os.environ.get("MAS_OUTPUT_DIR", "./output"))


# ★ 文件级写锁: 防止并行写入同一文件导致数据损坏
class _FileLockManager:
    """全局文件写锁管理器 — 写操作互斥，读操作不阻塞"""
    _locks: Dict[str, asyncio.Lock] = {}

    @classmethod
    def get_lock(cls, path: str) -> asyncio.Lock:
        if path not in cls._locks:
            cls._locks[path] = asyncio.Lock()
        return cls._locks[path]


def _resolve_path(path_str: str) -> Path:
    """将用户提供的路径解析为绝对路径: 相对路径放入 output/ 目录"""
    p = Path(path_str)
    if p.is_absolute():
        return p
    # 防止 LLM 传入 "output/xxx.md" 导致 output/output/xxx.md
    rel = str(p).replace("\\", "/")
    if rel.startswith("output/"):
        p = Path(rel[len("output/"):])
    resolved = _OUTPUT_DIR / p
    resolved.parent.mkdir(parents=True, exist_ok=True)
    return resolved


class FileReader(BaseTool):
    tool_id = "file_reader"
    tool_name = "File Reader"
    description = (
        "Read content from a local file. "
        "Args: {path, encoding?, offset?, limit?}. "
        "offset: start line number (0-based, default 0). "
        "limit: max lines to read (default 200). "
        "For large files, use offset+limit to read in chunks. "
        "Returns has_more=true if file is not fully read."
    )

    async def execute(self, params: Dict[str, Any]) -> Any:
        path_str = params.get("path", "")
        encoding = params.get("encoding", "utf-8")
        offset = int(params.get("offset", 0))
        limit = int(params.get("limit", 200))
        path = _resolve_path(path_str)

        try:
            with open(path, "r", encoding=encoding) as f:
                all_lines = f.readlines()
        except Exception as e:
            return {"error": str(e), "path": str(path)}

        total = len(all_lines)

        # 小文件直接返回全部
        if total <= limit and offset == 0:
            content = "".join(all_lines)
            return {
                "content": content,
                "path": str(path),
                "size": len(content),
                "total_lines": total,
                "has_more": False,
            }

        # 大文件分段读取
        chunk = all_lines[offset: offset + limit]
        content = "".join(chunk)
        end_line = min(offset + limit, total)
        has_more = end_line < total
        remaining = max(0, total - end_line)

        result: Dict[str, Any] = {
            "content": content,
            "path": str(path),
            "size": len(content),
            "offset": offset,
            "end_line": end_line,
            "total_lines": total,
            "lines_read": len(chunk),
            "has_more": has_more,
            "remaining_lines": remaining,
        }

        if has_more:
            result["hint"] = (
                f"已读取第 {offset+1}-{end_line} 行 (共 {total} 行)。"
                f"还有 {remaining} 行未读取。"
                f"如需继续，请调用: file_reader(path=\"{path_str}\", offset={end_line})"
                f"\n★ 建议: 先摘要已读内容，再决定是否需要继续读取。"
            )
        else:
            result["hint"] = f"已读取全部内容 (第 {offset+1}-{end_line} 行，共 {total} 行)。"

        return result


    def get_schema(self) -> dict:
        return {
            "name": self.tool_id,
            "description": "读取本地文件(支持分段读取大文件)",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "文件绝对或相对路径"},
                    "offset": {"type": "integer", "description": "起始字符位置 (用于分段)"},
                    "limit": {"type": "integer", "description": "读取字符数限制"}
                },
                "required": ["path"]
            }
        }

class FileWriter(BaseTool):
    tool_id = "file_writer"
    tool_name = "File Writer"
    description = (
        "Write content to a local file. "
        "Args: {path, content?, bus_refs?, template?, mode}. "
        "mode: 'w'(覆盖写入,默认) | 'a'(追加写入,推荐用于分步写入同一文件). "
        "★ bus_refs: 传入总线 key 列表，工具自动从总线读取完整内容并写入文件. "
        "★ 并行安全: 写操作自动加锁，多节点可安全写同一文件."
    )

    def __init__(self, bus: "ContextBus | None" = None):
        super().__init__()
        self._bus = bus

    async def execute(self, params: Dict[str, Any]) -> Any:
        path_str = params.get("path", "")
        mode = params.get("mode", "w")
        # 支持 LLM 传 "add"/"append" 别名
        if mode in ("add", "append"):
            mode = "a"
        path = _resolve_path(path_str)

        bus_refs = params.get("bus_refs", None)

        # ★ 所有写操作通过文件锁保护
        lock = _FileLockManager.get_lock(str(path))
        async with lock:
            if bus_refs and self._bus is not None:
                return self._write_from_bus(path, bus_refs, params, mode)
            else:
                content = params.get("content", "")
                return self._write_content(path, content, mode)

    def _write_content(self, path: Path, content: str, mode: str) -> Dict[str, Any]:
        try:
            with open(path, mode, encoding="utf-8") as f:
                f.write(content)
            return {
                "status": "ok",
                "path": str(path),
                "bytes_written": len(content),
                "message": (
                    f"✅ 文件已成功写入: {path} ({len(content)} 字节)。"
                    f"任务完成，请勿重复调用 file_writer。"
                    f"请在 [output]: 中输出简要的完成确认即可。"
                ),
            }
        except Exception as e:
            return {"error": str(e), "path": str(path)}

    def _write_from_bus(
        self, path: Path, bus_refs: list, params: Dict[str, Any], mode: str
    ) -> Dict[str, Any]:
        """从总线读取多个 key 的数据并拼装写入文件"""
        template = params.get("template", None)
        collected = {}
        errors = []

        for ref in bus_refs:
            key = ref.strip() if isinstance(ref, str) else str(ref)
            data = self._bus.get_task(key)
            if data is None:
                # 尝试模糊匹配
                all_keys = self._bus.list_task_keys()
                matches = [k for k in all_keys if key in k]
                if matches:
                    data = self._bus.get_task(matches[0])
                    key = matches[0]
            if data is not None:
                if isinstance(data, dict):
                    value = data.get("value", data.get("result_summary", ""))
                else:
                    value = data
                collected[key] = str(value)
            else:
                errors.append(f"Key '{ref}' 未找到")

        if errors and not collected:
            return {"error": "所有 bus_refs 均未找到", "details": errors}

        # 拼装内容
        if template:
            # 模板替换: {bus_key} → 对应内容
            content = template
            for key, val in collected.items():
                # 支持 {full_key} 或 {短key}（去掉 node_id 前缀）
                short_key = key.split(":", 1)[-1] if ":" in key else key
                content = content.replace(f"{{{key}}}", val)
                content = content.replace(f"{{{short_key}}}", val)
        else:
            # 无模板: 按顺序拼接，用双换行分隔
            parts = [collected[ref.strip() if isinstance(ref, str) else str(ref)]
                     for ref in bus_refs if (ref.strip() if isinstance(ref, str) else str(ref)) in collected]
            # 如果有些 key 是模糊匹配的，也加上
            if len(parts) < len(collected):
                parts = list(collected.values())
            content = "\n\n".join(parts)

        return self._write_content(path, content, mode)


    def get_schema(self) -> dict:
        return {
            "name": self.tool_id,
            "description": "写入文件(支持 bus_refs 直写总线数据)",
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "输出文件路径"},
                    "content": {"type": "string", "description": "要写入的完整文本内容"},
                    "mode": {"type": "string", "enum": ["w", "a"], "description": "写入模式: 'w'覆盖(默认), 'a'追加"},
                    "bus_refs": {"type": "array", "items": {"type": "string"}, "description": "直接从系统总线提取内容的 key 列表(需带命名空间，如 system_root:key)"},
                    "template": {"type": "string", "description": "模板字符串，用于 bus_refs 的拼装，如 '# Title\n{key1}\n{key2}'"}
                },
                "required": ["path"]
            }
        }
