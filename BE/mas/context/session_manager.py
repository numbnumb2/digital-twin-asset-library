"""
mas.context.session_manager
============================
会话管理器 — 支持多会话切换和历史任务恢复。

每个 Session 对应一个独立的任务线程（类似聊天对话），
包含自己的 bus 状态和对话历史。用户可以:
- 新建会话
- 切换到已有会话
- 继续中断的历史任务
- 列出所有历史会话

会话数据持久化到磁盘 (JSON), 进程重启后可恢复。
"""

from __future__ import annotations

import json
import logging
import os
import time
from pathlib import Path
from datetime import datetime
from typing import Any, Dict, List, Optional


_logger = logging.getLogger("SessionManager")

# 默认会话存储目录 (Dynamic absolute path for BE)
_BE_DIR = Path(__file__).resolve().parent.parent.parent
DEFAULT_SESSIONS_DIR = str(_BE_DIR / "sessions")


class SessionInfo:
    """会话元信息"""

    def __init__(
        self,
        session_id: str,
        name: str = "",
        created_at: str = "",
        updated_at: str = "",
        turn_count: int = 0,
        last_prompt: str = "",
        status: str = "active",
        bus_entries: int = 0,
    ):
        self.session_id = session_id
        self.name = name or session_id
        self.created_at = created_at or datetime.now().isoformat()
        self.updated_at = updated_at or self.created_at
        self.turn_count = turn_count
        self.last_prompt = last_prompt
        self.status = status  # active | completed | archived
        self.bus_entries = bus_entries

    def to_dict(self) -> Dict[str, Any]:
        return {
            "session_id": self.session_id,
            "name": self.name,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "turn_count": self.turn_count,
            "last_prompt": self.last_prompt,
            "status": self.status,
            "bus_entries": self.bus_entries,
        }

    @classmethod
    def from_dict(cls, d: Dict[str, Any]) -> "SessionInfo":
        return cls(**{k: v for k, v in d.items() if k in cls.__init__.__code__.co_varnames})


class SessionManager:
    """
    会话管理器。

    目录结构:
        sessions/
          _index.json          # 所有会话的索引
          session_001/
            meta.json           # 会话元信息
            bus_state.json      # 总线状态快照
            history.json        # 对话历史
          session_002/
            ...
    """

    def __init__(self, sessions_dir: str = DEFAULT_SESSIONS_DIR):
        self._dir = sessions_dir
        self._index_path = os.path.join(sessions_dir, "_index.json")
        self._sessions: Dict[str, SessionInfo] = {}
        self._current_id: Optional[str] = None
        self._loaded = False

    def _ensure_dir(self) -> None:
        os.makedirs(self._dir, exist_ok=True)

    def load_index(self) -> None:
        """从磁盘加载会话索引"""
        self._ensure_dir()
        if os.path.exists(self._index_path):
            try:
                with open(self._index_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                for sid, info_dict in data.get("sessions", {}).items():
                    self._sessions[sid] = SessionInfo.from_dict(info_dict)
                self._current_id = data.get("current_session_id")
                _logger.info(f"Loaded {len(self._sessions)} sessions from index")
            except Exception as e:
                _logger.warning(f"Failed to load session index: {e}")
        self._loaded = True

    def _save_index(self) -> None:
        """保存会话索引到磁盘"""
        self._ensure_dir()
        data = {
            "sessions": {sid: info.to_dict() for sid, info in self._sessions.items()},
            "current_session_id": self._current_id,
            "updated_at": datetime.now().isoformat(),
        }
        with open(self._index_path, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=2)

    # ─────────────────────────────────────────────────────────────
    # 会话 CRUD
    # ─────────────────────────────────────────────────────────────

    def create_session(self, name: str = "") -> SessionInfo:
        """创建新会话"""
        # 生成自增 ID
        existing_nums = []
        for sid in self._sessions:
            try:
                existing_nums.append(int(sid.replace("session_", "")))
            except ValueError:
                pass
        next_num = max(existing_nums, default=0) + 1
        session_id = f"session_{next_num:03d}"

        if not name:
            name = f"会话 {next_num}"

        info = SessionInfo(session_id=session_id, name=name)
        self._sessions[session_id] = info
        self._current_id = session_id

        # 创建会话目录
        session_dir = os.path.join(self._dir, session_id)
        os.makedirs(session_dir, exist_ok=True)

        # 保存 meta
        self._save_session_meta(session_id)
        self._save_index()

        _logger.info(f"Created session: {session_id} ({name})")
        return info

    def switch_session(self, session_id: str) -> Optional[SessionInfo]:
        """切换到指定会话"""
        if session_id not in self._sessions:
            _logger.warning(f"Session not found: {session_id}")
            return None
        self._current_id = session_id
        self._save_index()
        _logger.info(f"Switched to session: {session_id}")
        return self._sessions[session_id]

    def rename_session(self, session_id: str, new_name: str) -> bool:
        """重命名会话"""
        if session_id not in self._sessions:
            return False
        self._sessions[session_id].name = new_name
        self._save_session_meta(session_id)
        self._save_index()
        return True

    def delete_session(self, session_id: str, force: bool = False) -> bool:
        """删除会话 (从索引和磁盘移除)"""
        if session_id not in self._sessions:
            return False

        # 从内存移除
        del self._sessions[session_id]
        if self._current_id == session_id:
            self._current_id = None

        # 从磁盘移除目录
        import shutil
        session_dir = self._session_dir(session_id)
        if os.path.exists(session_dir):
            try:
                shutil.rmtree(session_dir)
            except Exception as e:
                _logger.warning(f"Failed to remove session dir: {e}")

        self._save_index()
        _logger.info(f"Deleted session: {session_id}")
        return True

    def cleanup_empty_sessions(self) -> int:
        """清理空会话 (turn_count=0 且非当前会话)"""
        to_remove = []
        for sid, info in self._sessions.items():
            if info.turn_count == 0 and sid != self._current_id:
                to_remove.append(sid)

        for sid in to_remove:
            self.delete_session(sid)

        if to_remove:
            _logger.info(f"Cleaned up {len(to_remove)} empty sessions")
        return len(to_remove)

    def list_sessions(self, include_archived: bool = False) -> List[SessionInfo]:
        """列出所有会话"""
        sessions = list(self._sessions.values())
        if not include_archived:
            sessions = [s for s in sessions if s.status != "archived"]
        # 按更新时间倒序
        sessions.sort(key=lambda s: s.updated_at, reverse=True)
        return sessions

    @property
    def current_session(self) -> Optional[SessionInfo]:
        if self._current_id and self._current_id in self._sessions:
            return self._sessions[self._current_id]
        return None

    @property
    def current_session_id(self) -> Optional[str]:
        return self._current_id

    # ─────────────────────────────────────────────────────────────
    # 会话数据持久化
    # ─────────────────────────────────────────────────────────────

    def _session_dir(self, session_id: str) -> str:
        return os.path.join(self._dir, session_id)

    def _save_session_meta(self, session_id: str) -> None:
        """保存会话元信息"""
        info = self._sessions.get(session_id)
        if not info:
            return
        d = self._session_dir(session_id)
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "meta.json"), "w", encoding="utf-8") as f:
            json.dump(info.to_dict(), f, ensure_ascii=False, indent=2)

    async def save_bus_state(self, session_id: str, bus: Any) -> str:
        """保存会话的总线状态"""
        d = self._session_dir(session_id)
        os.makedirs(d, exist_ok=True)
        filepath = os.path.join(d, "bus_state.json")

        # 序列化 task_wall
        snapshot = {
            "meta": {
                "session_id": session_id,
                "saved_at": datetime.now().isoformat(),
                "total_entries": len(bus._task_wall),
            },
            "task_wall": {},
        }
        for key, value in bus._task_wall.items():
            try:
                json.dumps(value)
                snapshot["task_wall"][key] = value
            except (TypeError, ValueError):
                snapshot["task_wall"][key] = {
                    "value": str(value),
                    "type": "serialization_fallback",
                }

        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(snapshot, f, ensure_ascii=False, indent=2)

        # 更新 meta
        if session_id in self._sessions:
            self._sessions[session_id].bus_entries = len(snapshot["task_wall"])
            self._sessions[session_id].updated_at = datetime.now().isoformat()
            self._save_session_meta(session_id)
            self._save_index()

        _logger.info(f"Saved bus state for {session_id}: {len(snapshot['task_wall'])} entries")
        return filepath

    async def load_bus_state(self, session_id: str, bus: Any) -> int:
        """恢复会话的总线状态到 bus"""
        filepath = os.path.join(self._session_dir(session_id), "bus_state.json")
        if not os.path.exists(filepath):
            _logger.info(f"No bus state to restore for {session_id}")
            return 0

        try:
            with open(filepath, "r", encoding="utf-8") as f:
                snapshot = json.load(f)
        except Exception as e:
            _logger.error(f"Failed to load bus state: {e}")
            return 0

        task_wall_data = snapshot.get("task_wall", {})
        loaded = 0

        # 清空当前 bus 并恢复
        bus._task_wall.clear()
        for key, value in task_wall_data.items():
            bus._task_wall[key] = value
            loaded += 1

        _logger.info(f"Restored bus state for {session_id}: {loaded} entries")
        return loaded

    def save_conversation_history(self, session_id: str, history: List[Dict[str, str]]) -> None:
        """保存会话的对话历史"""
        d = self._session_dir(session_id)
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, "history.json"), "w", encoding="utf-8") as f:
            json.dump(history, f, ensure_ascii=False, indent=2)

    def load_conversation_history(self, session_id: str) -> List[Dict[str, str]]:
        """加载会话的对话历史"""
        filepath = os.path.join(self._session_dir(session_id), "history.json")
        if not os.path.exists(filepath):
            return []
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return []

    def update_session_after_task(
        self, session_id: str, prompt: str
    ) -> None:
        """任务完成后更新会话元信息"""
        if session_id not in self._sessions:
            return
        info = self._sessions[session_id]
        info.turn_count += 1
        info.last_prompt = prompt[:200]
        info.updated_at = datetime.now().isoformat()
        self._save_session_meta(session_id)
        self._save_index()

    # ─────────────────────────────────────────────────────────────
    # 前端 API 支持
    # ─────────────────────────────────────────────────────────────

    def list_sessions_for_api(self, include_archived: bool = False) -> List[Dict[str, Any]]:
        """返回可序列化的会话列表 (供前端展示)"""
        sessions = self.list_sessions(include_archived)
        current_id = self._current_id
        return [
            {
                **s.to_dict(),
                "is_current": s.session_id == current_id,
            }
            for s in sessions
        ]

    def get_session_detail(self, session_id: str) -> Optional[Dict[str, Any]]:
        """返回单个会话的详细信息 (供前端选择)"""
        if session_id not in self._sessions:
            return None
        info = self._sessions[session_id]
        d = self._session_dir(session_id)
        has_bus = os.path.exists(os.path.join(d, "bus_state.json"))
        has_history = os.path.exists(os.path.join(d, "history.json"))
        return {
            **info.to_dict(),
            "is_current": session_id == self._current_id,
            "has_bus_state": has_bus,
            "has_history": has_history,
            "session_dir": d,
        }
