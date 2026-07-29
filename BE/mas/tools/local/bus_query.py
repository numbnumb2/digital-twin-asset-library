"""bus_query — 总线查询系统级工具

供 agent 在 ReAct 执行阶段查询 bus 上的数据:
- list_keys: 列出所有 bus key 及摘要
- read_key: 读取指定 key 的完整内容
- search: 按前缀搜索 bus 条目
"""
from __future__ import annotations

from typing import Any, Dict, TYPE_CHECKING
from mas.tools.base import BaseTool

if TYPE_CHECKING:
    from mas.context.context_bus import ContextBus


class BusQueryTool(BaseTool):
    """系统级工具: 查询总线(Bus)上的数据"""

    tool_id = "bus_query"
    tool_name = "Bus Query"
    description = (
        "Query the context bus for available data from current/previous tasks. "
        "Args: {action, key?, prefix?, filepath?, offset?, limit?}. "
        "Actions: 'list_keys' (list all available bus entries), "
        "'read_key' (read content of a specific key, supports offset/limit for large data), "
        "'search' (search by prefix), "
        "'list_snapshots' (list historical bus snapshots on disk), "
        "'load_snapshot' (load a historical snapshot into bus, requires filepath)."
    )

    def __init__(self, bus: "ContextBus | None" = None):
        super().__init__()
        self._bus = bus

    async def execute(self, params: Dict[str, Any]) -> Any:
        if self._bus is None:
            return {"error": "Bus not available"}

        action = params.get("action", "list_keys")

        if action == "list_keys":
            return self._do_list_keys()
        elif action == "read_key":
            key = params.get("key", "")
            if not key:
                return {"error": "缺少参数 'key'，请指定要读取的 bus key"}
            return self._do_read_key(key, params)
        elif action == "search":
            prefix = params.get("prefix", "")
            if not prefix:
                return {"error": "缺少参数 'prefix'，请指定搜索前缀"}
            return self._do_search(prefix)
        elif action == "list_snapshots":
            return self._do_list_snapshots()
        elif action == "load_snapshot":
            filepath = params.get("filepath", "")
            if not filepath:
                return {"error": "缺少参数 'filepath'，请指定快照文件路径"}
            prefix = params.get("prefix", "history:")
            return await self._do_load_snapshot(filepath, prefix)
        else:
            return {
                "error": f"未知 action: {action}",
                "available_actions": ["list_keys", "read_key", "search", "list_snapshots", "load_snapshot"],
            }

    def _do_list_keys(self) -> Dict[str, Any]:
        """列出所有 bus key 及摘要"""
        keys = self._bus.list_task_keys()
        if not keys:
            return {"keys": [], "count": 0, "message": "总线上暂无数据"}

        entries = []
        for key in keys[:30]:  # 最多返回 30 个
            data = self._bus.get_task(key)
            if data and isinstance(data, dict):
                value = data.get("value", data.get("result_summary", ""))
                preview = str(value)[:100].replace("\n", " ")
                entries.append({
                    "key": key,
                    "size": len(str(value)),
                    "preview": preview,
                })
            else:
                entries.append({"key": key, "size": 0, "preview": ""})

        return {"keys": entries, "count": len(keys)}

    def _do_read_key(self, key: str, params: Dict[str, Any] | None = None) -> Dict[str, Any]:
        """读取指定 key 的内容 (支持分段读取大数据)"""
        params = params or {}
        offset = int(params.get("offset", 0))
        limit = int(params.get("limit", 200))

        data = self._bus.get_task(key)
        if data is None:
            # 尝试模糊匹配
            all_keys = self._bus.list_task_keys()
            matches = [k for k in all_keys if key in k]
            if matches:
                return {
                    "error": f"精确 key '{key}' 未找到",
                    "similar_keys": matches[:5],
                    "suggestion": "请使用完整的 key 名称",
                }
            return {"error": f"Key '{key}' 不存在", "available_keys": all_keys[:10]}

        if isinstance(data, dict):
            value = str(data.get("value", data.get("result_summary", "")))
            status = data.get("status", "")
            dtype = data.get("type", "")
        else:
            value = str(data)
            status = ""
            dtype = ""

        # 按行分段
        lines = value.split("\n")
        total = len(lines)

        # 小数据直接返回
        if total <= limit and offset == 0:
            return {
                "key": key,
                "content": value,
                "size": len(value),
                "total_lines": total,
                "has_more": False,
                "status": status,
                "type": dtype,
            }

        # 大数据分段读取
        chunk = lines[offset: offset + limit]
        content = "\n".join(chunk)
        end_line = min(offset + limit, total)
        has_more = end_line < total
        remaining = max(0, total - end_line)

        result: Dict[str, Any] = {
            "key": key,
            "content": content,
            "size": len(content),
            "offset": offset,
            "end_line": end_line,
            "total_lines": total,
            "lines_read": len(chunk),
            "has_more": has_more,
            "remaining_lines": remaining,
            "status": status,
            "type": dtype,
        }

        if has_more:
            result["hint"] = (
                f"已读取第 {offset+1}-{end_line} 行 (共 {total} 行)。"
                f"还有 {remaining} 行未读取。"
                f'如需继续: bus_query(action="read_key", key="{key}", offset={end_line})'
                f"\n★ 建议: 先摘要已读内容，再决定是否需要继续读取。"
            )
        else:
            result["hint"] = f"已读取全部内容 (第 {offset+1}-{end_line} 行，共 {total} 行)。"

        return result

    def _do_search(self, prefix: str) -> Dict[str, Any]:
        """按前缀搜索 bus 条目"""
        results = self._bus.query_tasks(prefix)
        if not results:
            return {"prefix": prefix, "results": [], "count": 0,
                    "message": f"未找到以 '{prefix}' 开头的条目"}

        entries = []
        for key, data in list(results.items())[:20]:
            if isinstance(data, dict):
                value = data.get("value", "")
                entries.append({
                    "key": key,
                    "size": len(str(value)),
                    "preview": str(value)[:100].replace("\n", " "),
                })
            else:
                entries.append({"key": key, "size": len(str(data)),
                                "preview": str(data)[:100]})

        return {"prefix": prefix, "results": entries, "count": len(results)}

    def _do_list_snapshots(self) -> Dict[str, Any]:
        """列出所有可用的历史快照"""
        snapshots = self._bus.list_snapshots()
        if not snapshots:
            return {"snapshots": [], "count": 0, "message": "暂无历史快照"}
        return {
            "snapshots": snapshots,
            "count": len(snapshots),
            "usage": "使用 load_snapshot action 加载快照，传入 filepath 参数",
        }

    async def _do_load_snapshot(self, filepath: str, prefix: str = "history:") -> Dict[str, Any]:
        """加载历史快照到当前总线"""
        loaded = await self._bus.load_state(filepath, merge=True, prefix=prefix)
        if loaded == 0:
            return {"error": f"加载失败或文件为空: {filepath}"}
        return {
            "loaded_entries": loaded,
            "filepath": filepath,
            "prefix": prefix,
            "message": f"成功从快照加载 {loaded} 条历史数据 (key 前缀: '{prefix}')",
        }

    def get_schema(self) -> dict:
        return {
            "name": self.tool_id,
            "description": "查询总线数据(已收集的前置上下文)。若不知道完整 key，先列表或搜索。",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {"type": "string", "enum": ["list_keys", "read_key", "search"], "description": "执行的动作"},
                    "key": {"type": "string", "description": "需精确指定的总线键名(read_key专有)"},
                    "prefix": {"type": "string", "description": "检索前缀(search专有)"},
                    "offset": {"type": "integer", "description": "分页用，跳过数据量"},
                    "limit": {"type": "integer", "description": "截断限制"}
                },
                "required": ["action"]
            }
        }
