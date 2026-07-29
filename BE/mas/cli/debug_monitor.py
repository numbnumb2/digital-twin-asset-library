"""
mas.cli.debug_monitor
======================
调试监控模块 — 提供分支级数据流可视化。

功能:
1. 每个分支独立日志文件 (debug_output/branch_<id>.log)
2. Bus 状态实时导出 (debug_output/_bus_state.txt)
3. 执行时间线 (debug_output/_timeline.txt)
4. 依赖数据流追踪 (debug_output/_data_flow.txt)

使用:
  在 Shell 中输入 [debug on] 开启调试模式
  打开另一个终端: tail -f debug_output/_timeline.txt
  查看特定分支: tail -f debug_output/branch_2__generate_questions.log
  查看 bus 状态: cat debug_output/_bus_state.txt
"""

from __future__ import annotations

import json
import os
import time
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from mas.core.enums import ProgressEvent
from mas.context.context_bus import ContextBus


class DebugMonitor:
    """
    调试监控器 — 将执行数据流写入文件系统, 供外部终端实时查看。

    目录结构:
    debug_output/
      _timeline.txt          全局时间线 (所有事件按时间排序)
      _bus_state.txt          Bus task_wall 快照 (每次更新覆写)
      _data_flow.txt          依赖数据流追踪 (谁产出了什么, 谁消费了什么)
      system_root.log         System 节点日志
      branch_2__gen_q.log     分支节点日志 (文件名 = node_id 清理版)
      branch_3__solve_q1.log  ...
    """

    def __init__(self, output_dir: Optional[str] = None):
        if output_dir is None:
            _BE_DIR = Path(__file__).resolve().parent.parent.parent
            self._dir = _BE_DIR / "debug_output"
        else:
            self._dir = Path(output_dir)
        self._dir.mkdir(parents=True, exist_ok=True)
        self._bus: Optional[ContextBus] = None
        self._active = False
        self._start_time = time.time()

        # 清理旧文件
        for f in self._dir.glob("*.log"):
            f.unlink()
        for f in self._dir.glob("*.txt"):
            f.unlink()

        # 创建全局文件
        self._timeline_path = self._dir / "_timeline.txt"
        self._bus_state_path = self._dir / "_bus_state.txt"
        self._data_flow_path = self._dir / "_data_flow.txt"

        self._write_file(self._timeline_path,
                         f"=== MAS 执行时间线 === (启动: {self._now()})\n\n")
        self._write_file(self._data_flow_path,
                         f"=== 数据流追踪 === (启动: {self._now()})\n\n")
        self._write_file(self._bus_state_path, "(等待执行...)\n")

    def activate(self, bus: ContextBus) -> None:
        """激活监控, 绑定 bus"""
        self._bus = bus
        self._active = True
        self._log_timeline("MONITOR", "调试监控已激活")

    def deactivate(self) -> None:
        self._active = False

    @property
    def is_active(self) -> bool:
        return self._active

    # =========================================================================
    # 进度回调 (替代 Shell 的 _progress_callback)
    # =========================================================================

    def progress_callback(
        self, node_id: str, event: Any, detail: str = "", depth: int = 0,
    ) -> None:
        """
        增强版进度回调:
        - 写入全局时间线
        - 写入分支级日志
        - 特定事件触发 bus 状态快照和数据流记录
        """
        if not self._active:
            return

        event_name = event.value if hasattr(event, "value") else str(event)
        detail_str = str(detail).encode('utf-8', 'replace').decode('utf-8')

        # 全局时间线
        self._log_timeline(node_id, f"[{event_name}] {detail_str[:200]}")

        # 分支级日志
        self._log_branch(node_id, event_name, detail_str)

        # 特定事件触发额外记录
        if event_name == "PLAN_VALIDATED":
            self._log_data_flow(node_id, "PLAN", detail_str)
        elif event_name == "BRANCH_SPAWNING":
            self._log_data_flow(node_id, "SPAWN", detail_str[:500])
        elif event_name == "STEP_COMPLETED":
            self._log_data_flow(node_id, "OUTPUT", detail_str[:200])
        elif event_name == "BRANCH_COLLECTED":
            self._log_data_flow(node_id, "COLLECT", detail_str[:200])
        elif event_name == "DEBUG_INFO" and "结构化输出" in detail_str:
            self._log_data_flow(node_id, "KEYED", detail_str[:300])
        elif event_name == "DEBUG_INFO" and "索引" in detail_str:
            self._log_data_flow(node_id, "INDEX", detail_str[:300])
        elif event_name == "BRANCH_WAITING":
            self._log_data_flow(node_id, "WAIT", detail_str[:200])

        # 每次 COORDINATION/BRANCH_COLLECTED 后刷新 bus 快照
        if event_name in ("BRANCH_COLLECTED", "STEP_COMPLETED", "NODE_FINISHED"):
            self._dump_bus_state()

    # =========================================================================
    # Bus 状态快照
    # =========================================================================

    def _dump_bus_state(self) -> None:
        """将 bus task_wall 的完整状态写入文件"""
        if not self._bus:
            return

        lines = [
            f"=== Bus Task Wall 快照 ===",
            f"时间: {self._now()}",
            f"总条目: {len(self._bus._task_wall)}",
            f"{'=' * 60}\n",
        ]

        # 按 node_id 分组
        grouped: Dict[str, List[str]] = {}
        for key in sorted(self._bus._task_wall.keys()):
            entry = self._bus._task_wall[key]
            if ":" in key:
                node_part = key.split(":")[0]
            else:
                node_part = "_global"
            grouped.setdefault(node_part, [])

            # 格式化值
            if isinstance(entry, dict):
                value = entry.get("value", entry.get("result_summary", ""))
                updated = entry.get("updated_at", "")
                type_hint = entry.get("type", "")
                val_preview = str(value)[:150].replace("\n", "\\n")
                lines_for_key = f"  {key}\n    值({len(str(value))}字): {val_preview}..."
                if type_hint:
                    lines_for_key += f"\n    类型: {type_hint}"
            else:
                lines_for_key = f"  {key}\n    值: {str(entry)[:150]}..."

            grouped[node_part].append(lines_for_key)

        for node_part in sorted(grouped.keys()):
            lines.append(f"\n┌─ {node_part} ({len(grouped[node_part])} 条)")
            for item in grouped[node_part]:
                lines.append(f"│ {item}")
            lines.append(f"└{'─' * 50}")

        # 节点注册表
        lines.append(f"\n\n=== 节点注册表 ===")
        for node in self._bus.get_all_nodes():
            lines.append(
                f"  {node.node_id:<40} state={node.state.value:<12} "
                f"depth={node.depth} goal={node.goal[:50]}..."
            )

        self._write_file(self._bus_state_path, "\n".join(lines))

    def dump_bus_to_console(self) -> str:
        """返回 bus 状态的可打印文本 (供 shell [bus] 命令使用)"""
        if not self._bus:
            return "(Bus 未初始化)"
        self._dump_bus_state()
        return self._bus_state_path.read_text(encoding="utf-8")

    # =========================================================================
    # 日志写入
    # =========================================================================

    def _log_timeline(self, node_id: str, message: str) -> None:
        elapsed = time.time() - self._start_time
        line = f"[{elapsed:8.2f}s] [{node_id:<35}] {message}\n"
        self._append_file(self._timeline_path, line)

    def _log_branch(self, node_id: str, event_name: str, detail: str) -> None:
        # 文件名: 清理 node_id 中的特殊字符
        safe_name = node_id.replace(":", "__").replace("/", "_").replace(".", "_")
        # 截断过长的名字
        if len(safe_name) > 80:
            safe_name = safe_name[:80]
        log_path = self._dir / f"{safe_name}.log"

        # 第一次写入时创建头部
        if not log_path.exists():
            header = (
                f"{'=' * 60}\n"
                f"分支日志: {node_id}\n"
                f"启动时间: {self._now()}\n"
                f"{'=' * 60}\n\n"
            )
            self._write_file(log_path, header)

        elapsed = time.time() - self._start_time
        # 根据事件类型格式化 (★ 不截断关键信息)
        if event_name == "NODE_STARTED":
            # ★ 完整记录节点 goal (不截断)
            block = (
                f"\n[{elapsed:8.2f}s] ★★ 节点启动 ★★\n"
                f"{'─' * 40}\n"
                f"{detail}\n"
                f"{'─' * 40}\n\n"
            )
        elif event_name == "PLAN_VALIDATED":
            block = (
                f"\n[{elapsed:8.2f}s] ★ 执行计划:\n"
                f"{'─' * 40}\n"
                f"{detail}\n"
                f"{'─' * 40}\n\n"
            )
        elif event_name == "BRANCH_SPAWNING":
            # ★ 完整记录子分支指令 (不截断)
            block = (
                f"\n[{elapsed:8.2f}s] → 创建子分支:\n"
                f"{'─' * 30}\n"
                f"{detail}\n"
                f"{'─' * 30}\n\n"
            )
        elif event_name == "DEBUG_INFO":
            # ★ 完整记录调试信息 (不截断)
            block = (
                f"\n[{elapsed:8.2f}s] [DEBUG]\n"
                f"{detail}\n\n"
            )
        elif event_name == "STEP_EXECUTING":
            block = f"[{elapsed:8.2f}s] ▶ {detail}\n"
        elif event_name == "STEP_COMPLETED":
            block = f"[{elapsed:8.2f}s] ✓ {detail}\n"
        elif event_name == "REACT_STEP_FAILED":
            block = f"[{elapsed:8.2f}s] ✗ {detail}\n"
        elif event_name == "NODE_FINISHED":
            block = f"\n[{elapsed:8.2f}s] === 节点完成: {detail} ===\n\n"
        elif event_name in ("REACT_EVALUATING", "REACT_REPLAN", "REACT_ESCALATE"):
            block = f"[{elapsed:8.2f}s] ⚠ [{event_name}] {detail}\n"
        elif event_name == "INTENT_ANALYSIS":
            # ★ 完整记录意图分析 (含完整 goal)
            block = f"\n[{elapsed:8.2f}s] [意图分析]\n{detail}\n\n"
        else:
            block = f"[{elapsed:8.2f}s] [{event_name}] {detail[:500]}\n"

        self._append_file(log_path, block)

    def _log_data_flow(self, node_id: str, flow_type: str, detail: str) -> None:
        elapsed = time.time() - self._start_time
        line = f"[{elapsed:8.2f}s] [{flow_type:<8}] [{node_id:<35}] {detail}\n"
        self._append_file(self._data_flow_path, line)

    # =========================================================================
    # 文件工具
    # =========================================================================

    def _write_file(self, path: Path, content: str) -> None:
        try:
            path.write_text(content, encoding="utf-8")
        except Exception:
            pass

    def _append_file(self, path: Path, content: str) -> None:
        try:
            with open(path, "a", encoding="utf-8") as f:
                f.write(content)
        except Exception:
            pass

    @staticmethod
    def _now() -> str:
        return datetime.now().strftime("%H:%M:%S.%f")[:-3]

    # =========================================================================
    # Shell 集成
    # =========================================================================

    def get_branch_files(self) -> List[str]:
        """列出所有分支日志文件"""
        return sorted([
            f.name for f in self._dir.glob("*.log")
        ])

    def read_branch_log(self, filename: str) -> str:
        """读取指定分支日志"""
        path = self._dir / filename
        if path.exists():
            return path.read_text(encoding="utf-8")
        return f"(文件不存在: {filename})"

    def read_timeline(self, tail: int = 50) -> str:
        """读取时间线最近 N 行"""
        if self._timeline_path.exists():
            lines = self._timeline_path.read_text(encoding="utf-8").split("\n")
            return "\n".join(lines[-tail:])
        return "(时间线为空)"

    def read_data_flow(self, tail: int = 50) -> str:
        """读取数据流最近 N 行"""
        if self._data_flow_path.exists():
            lines = self._data_flow_path.read_text(encoding="utf-8").split("\n")
            return "\n".join(lines[-tail:])
        return "(数据流为空)"