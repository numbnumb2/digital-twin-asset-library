"""
mas.skills.registry
====================
Skills 注册表 — 自动从 skills/templates/ 目录发现认知工作流组件。

支持两种格式:
1. 目录格式 (推荐): templates/skill_name/SKILL.md + scripts/ + references/ + assets/
2. 遗留格式 (兼容): templates/skill_id.yaml

SKILL.md 格式:
  --- (YAML frontmatter: name, description, version, author, tags) ---
  # Markdown Body (详细的 SOP 指令)
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Any, Dict, List, Optional

from mas.core.enums import ToolTier
from mas.core.protocols import SkillEntry


_logger = logging.getLogger("SkillsRegistry")


# =============================================================================
# YAML 加载辅助
# =============================================================================

def _parse_skill_md(path: Path) -> Dict[str, Any]:
    """
    解析 SKILL.md: YAML frontmatter + Markdown body。
    
    格式:
      ---
      name: my-skill
      description: ...
      version: 1.0.0
      ---
      # Markdown SOP 指令
      ...
    
    Returns:
        {frontmatter 字段 + 'instructions': markdown_body}
    """
    text = path.read_text(encoding="utf-8")
    
    # 分离 YAML frontmatter 和 Markdown body
    if text.startswith("---"):
        parts = text.split("---", 2)
        if len(parts) >= 3:
            frontmatter_text = parts[1].strip()
            markdown_body = parts[2].strip()
        else:
            frontmatter_text = ""
            markdown_body = text
    else:
        frontmatter_text = ""
        markdown_body = text
    
    # 解析 frontmatter
    if frontmatter_text:
        try:
            import yaml
            data = yaml.safe_load(frontmatter_text) or {}
        except ImportError:
            data = _parse_simple_yaml(frontmatter_text)
    else:
        data = {}
    
    # Markdown body 作为 instructions (完整 SOP)
    data["instructions"] = markdown_body
    
    # 用 name 作为 skill_id (如果没有显式 skill_id)
    if "skill_id" not in data and "name" in data:
        data["skill_id"] = data["name"]
    
    return data


def _load_yaml(path: Path) -> Dict[str, Any]:
    """加载 YAML 文件"""
    text = path.read_text(encoding="utf-8")
    try:
        import yaml  # type: ignore
        return yaml.safe_load(text) or {}
    except ImportError:
        return _parse_simple_yaml(text)


def _parse_simple_yaml(text: str) -> Dict[str, Any]:
    """简易 YAML 子集解析器 (支持多行 | 语法)"""
    result: Dict[str, Any] = {}
    current_key: Optional[str] = None
    current_multiline: Optional[List[str]] = None

    for line in text.split("\n"):
        stripped = line.rstrip()

        # 多行模式中
        if current_multiline is not None:
            indent = len(line) - len(line.lstrip())
            if indent >= 2 and stripped:
                current_multiline.append(stripped)
                continue
            else:
                # 多行结束
                if current_key:
                    result[current_key] = "\n".join(current_multiline)
                current_key = None
                current_multiline = None

        if not stripped or stripped.startswith("#"):
            continue

        indent = len(line) - len(line.lstrip())
        if indent == 0 and ":" in stripped:
            key, _, val = stripped.partition(":")
            key = key.strip()
            val = val.strip()
            if val == "|":
                current_key = key
                current_multiline = []
            elif val.startswith("[") or val.startswith("-"):
                # 列表开头在同一行 (不支持)
                result[key] = val
            elif val:
                result[key] = val
            else:
                current_key = key
                result[key] = []
                continue
        elif indent >= 2 and stripped.startswith("- "):
            item = stripped[2:].strip()
            if current_key and isinstance(result.get(current_key), list):
                result[current_key].append(item)

    # 收尾
    if current_multiline is not None and current_key:
        result[current_key] = "\n".join(current_multiline)

    return result


# =============================================================================
# 角色模板
# =============================================================================

class RoleTemplate:
    """认知工作流组件 — 支持 SKILL.md 目录格式和遗留 YAML 格式"""

    def __init__(self, data: Dict[str, Any], source_path: Optional[Path] = None):
        # ── 基础元数据 (Level 1: 启动时加载) ──
        self.skill_id: str = data.get("skill_id", "unknown")
        self.name: str = data.get("name", self.skill_id)
        self.category: str = data.get("category", "general")
        self.description: str = data.get("description", "")
        self.version: str = str(data.get("version", ""))
        self.author: str = data.get("author", "")
        self.tags: List[str] = data.get("tags", [])

        # ── 执行指令 (Level 2: 任务匹配后加载) ──
        self.instructions: str = data.get("instructions", "")
        self.tools: List[str] = data.get("tools", [])
        self.tool_usage: str = data.get("tool_usage", "")
        self.mcp_tools: List[Dict[str, Any]] = data.get("mcp_tools", [])

        # ── ★ 认知组件 (Level 2: 指导规划和推理) ──
        self.planning_guidance: str = data.get("planning_guidance", "")
        self.reasoning_patterns: str = data.get("reasoning_patterns", "")
        self.examples: List[Dict[str, str]] = data.get("examples", [])
        self.resources: List[Dict[str, str]] = data.get("resources", [])

        # ── ★ 目录结构 (SKILL.md 格式专用) ──
        self.scripts_dir: Optional[Path] = data.get("_scripts_dir")
        self.references_dir: Optional[Path] = data.get("_references_dir")
        self.assets_dir: Optional[Path] = data.get("_assets_dir")
        self.script_files: List[str] = data.get("_script_files", [])
        self.reference_files: List[str] = data.get("_reference_files", [])
        self.asset_files: List[str] = data.get("_asset_files", [])
        self.is_directory_skill: bool = data.get("_is_directory_skill", False)

        self.source_path = source_path

    def to_skill_entry(self) -> SkillEntry:
        """转换为 SkillEntry (注册到系统)"""
        return SkillEntry(
            skill_id=self.skill_id,
            name=self.name,
            description=self.description,
            category=self.category,
            tool_tier=ToolTier.LOCAL_LIGHT,
        )

    def to_dict(self) -> Dict[str, Any]:
        d = {
            "skill_id": self.skill_id, "name": self.name,
            "category": self.category, "description": self.description,
            "instructions": self.instructions[:200] + "..." if len(self.instructions) > 200 else self.instructions,
            "tools": self.tools, "tool_usage": self.tool_usage,
            "planning_guidance": self.planning_guidance,
            "reasoning_patterns": self.reasoning_patterns,
            "is_directory_skill": self.is_directory_skill,
        }
        if self.version:
            d["version"] = self.version
        if self.tags:
            d["tags"] = self.tags
        if self.script_files:
            d["scripts"] = [Path(s).name for s in self.script_files]
        if self.reference_files:
            d["references"] = [Path(r).name for r in self.reference_files]
        return d

    def get_planning_context(self) -> str:
        """
        获取规划阶段的认知注入文本。
        用于注入 generate_plan 的 prompt，指导 LLM 按领域 SOP 生成计划。
        """
        parts: List[str] = []
        if self.planning_guidance:
            parts.append(f"【{self.name} 规划策略】\n{self.planning_guidance}")
        if self.reasoning_patterns:
            parts.append(f"【{self.name} 推理模式】\n{self.reasoning_patterns}")
        if self.examples:
            examples_text = "\n".join(
                f"  - 输入: {ex.get('input', '')}\n    期望结构: {ex.get('expected_output_structure', '')}"
                for ex in self.examples[:3]
            )
            parts.append(f"【参考样例】\n{examples_text}")
        # ★ 目录格式: 列出可用的脚本和参考文件
        if self.script_files:
            scripts_text = "\n".join(f"  - {Path(s).name}: {s}" for s in self.script_files)
            parts.append(f"【可用脚本 (通过 sandbox_executor 调用)】\n{scripts_text}")
        if self.reference_files:
            refs_text = "\n".join(f"  - {Path(r).name}: {r}" for r in self.reference_files)
            parts.append(f"【参考文档 (通过 file_reader 按需读取)】\n{refs_text}")
        return "\n\n".join(parts)


# =============================================================================
# 注册表
# =============================================================================

class SkillsRegistry:
    """
    Skills 注册表 — 自动从 templates/ 发现角色, 同时支持手动注册工具。
    """

    def __init__(self):
        self._skills: Dict[str, SkillEntry] = {}       # tool/skill entries
        self._templates: Dict[str, RoleTemplate] = {}   # 角色模板
        self._logger = logging.getLogger("SkillsRegistry")

    # ─────────────────────────────────────────────────────────────
    # 自动发现
    # ─────────────────────────────────────────────────────────────

    def discover_templates(self) -> None:
        """
        扫描 skills/templates/ 目录, 加载所有 Skill 模板。
        
        支持两种格式:
        1. 目录格式: templates/skill_name/SKILL.md (推荐, 优先)
        2. 遗留 YAML: templates/skill_id.yaml (向后兼容)
        """
        template_dir = Path(__file__).parent / "templates"
        if not template_dir.exists():
            self._logger.warning(f"Template directory not found: {template_dir}")
            return

        # ★ 目录格式: 扫描子目录中的 SKILL.md
        for subdir in sorted(template_dir.iterdir()):
            if subdir.is_dir() and not subdir.name.startswith(("_", ".")):
                skill_md = subdir / "SKILL.md"
                if skill_md.exists():
                    try:
                        tmpl = self._load_dir_skill(subdir)
                        self._templates[tmpl.skill_id] = tmpl
                        self._logger.debug(
                            f"Loaded dir skill: {tmpl.skill_id} "
                            f"[scripts={len(tmpl.script_files)}, "
                            f"refs={len(tmpl.reference_files)}]"
                        )
                    except Exception as e:
                        self._logger.error(f"Failed to load dir skill {subdir}: {e}")

        # ★ 遗留 YAML 格式 (向后兼容, 不覆盖已加载的目录格式)
        for path in sorted(template_dir.glob("*.yaml")):
            try:
                data = _load_yaml(path)
                tmpl = RoleTemplate(data, source_path=path)
                if tmpl.skill_id not in self._templates:
                    self._templates[tmpl.skill_id] = tmpl
                    self._logger.debug(f"Loaded yaml skill: {tmpl.skill_id}")
            except Exception as e:
                self._logger.error(f"Failed to load template {path}: {e}")

        self._logger.info(f"Discovered {len(self._templates)} skills "
                          f"({sum(1 for t in self._templates.values() if t.is_directory_skill)} dir, "
                          f"{sum(1 for t in self._templates.values() if not t.is_directory_skill)} yaml)")

    def _load_dir_skill(self, skill_dir: Path) -> RoleTemplate:
        """
        从目录加载 SKILL.md 格式的 Skill。
        
        目录结构:
          skill_name/
            SKILL.md           ← YAML frontmatter + Markdown SOP
            scripts/           ← 可执行脚本 (可选)
            references/        ← 参考文档 (可选)
            assets/            ← 模板资源 (可选)
        """
        skill_md = skill_dir / "SKILL.md"
        data = _parse_skill_md(skill_md)
        
        # 如果没有 skill_id, 用目录名
        if "skill_id" not in data:
            data["skill_id"] = skill_dir.name
        
        data["_is_directory_skill"] = True
        
        # 发现 scripts/
        scripts_dir = skill_dir / "scripts"
        if scripts_dir.exists():
            data["_scripts_dir"] = scripts_dir
            data["_script_files"] = [
                str(f) for f in sorted(scripts_dir.iterdir())
                if f.is_file() and not f.name.startswith(".")
            ]
            # 自动确保 sandbox_executor 在工具列表中
            tools = data.setdefault("tools", [])
            if isinstance(tools, list) and "sandbox_executor" not in tools:
                tools.append("sandbox_executor")
        
        # 发现 references/
        refs_dir = skill_dir / "references"
        if refs_dir.exists():
            data["_references_dir"] = refs_dir
            data["_reference_files"] = [
                str(f) for f in sorted(refs_dir.iterdir())
                if f.is_file() and not f.name.startswith(".")
            ]
            tools = data.setdefault("tools", [])
            if isinstance(tools, list) and "file_reader" not in tools:
                tools.append("file_reader")
        
        # 发现 assets/
        assets_dir = skill_dir / "assets"
        if assets_dir.exists():
            data["_assets_dir"] = assets_dir
            data["_asset_files"] = [
                str(f) for f in sorted(assets_dir.iterdir())
                if f.is_file() and not f.name.startswith(".")
            ]
        
        return RoleTemplate(data, source_path=skill_md)

    # ─────────────────────────────────────────────────────────────
    # 手动注册 (工具 skill entries)
    # ─────────────────────────────────────────────────────────────

    def register(self, entry: SkillEntry) -> None:
        self._skills[entry.skill_id] = entry

    def register_batch(self, entries: List[SkillEntry]) -> None:
        for e in entries:
            self._skills[e.skill_id] = e

    def remove(self, skill_id: str) -> bool:
        if skill_id in self._skills:
            del self._skills[skill_id]; return True
        return False

    def get(self, skill_id: str) -> Optional[SkillEntry]:
        return self._skills.get(skill_id)

    def list_all(self) -> List[SkillEntry]:
        return list(self._skills.values())

    # ─────────────────────────────────────────────────────────────
    # 角色模板查询 (供 System 选择角色初始化 Branch)
    # ─────────────────────────────────────────────────────────────

    def get_template(self, skill_id: str) -> Optional[RoleTemplate]:
        return self._templates.get(skill_id)

    def list_templates(self) -> List[RoleTemplate]:
        return list(self._templates.values())

    def list_template_ids(self) -> List[str]:
        return list(self._templates.keys())

    def describe_templates_for_prompt(self) -> str:
        """
        生成供 System LLM 选择角色的描述 (Level 1: 仅元数据)。
        
        渐进式加载策略:
        - Level 1 (这里): 只返回 skill_id + description (~30 tokens/skill)
        - Level 2: 匹配后由 get_template() 加载完整 instructions + planning_guidance
        - Level 3: 执行中按需读取 examples/resources
        """
        if not self._templates:
            return "No role templates available."
        lines = ["可用角色模板 (用于初始化子分支):"]
        for tmpl in self._templates.values():
            has_guidance = " [★ 含领域策略]" if tmpl.planning_guidance else ""
            lines.append(f"  - {tmpl.skill_id} ({tmpl.category}): {tmpl.description}{has_guidance}")
        return "\n".join(lines)

    # ─────────────────────────────────────────────────────────────
    # 工具描述 (供 LLM Prompt)
    # ─────────────────────────────────────────────────────────────

    def describe_for_prompt(self, skill_ids: Optional[List[str]] = None) -> str:
        entries = (
            [self._skills[sid] for sid in skill_ids if sid in self._skills]
            if skill_ids else list(self._skills.values())
        )
        if not entries:
            return "No skills available."

        local = [e for e in entries if e.tool_tier == ToolTier.LOCAL_LIGHT]
        global_ = [e for e in entries if e.tool_tier == ToolTier.GLOBAL_HEAVY]
        lines: List[str] = []

        if local:
            lines.append("LOCAL tools (can call directly):")
            for e in local:
                lines.append(f"  - {e.skill_id}: {e.description}")
        if global_:
            lines.append("GLOBAL tools (async, via bus):")
            for e in global_:
                lines.append(f"  - {e.skill_id}: {e.description} [REQUIRES BUS]")

        lines.append("")
        lines.append("For LOCAL steps, only use LOCAL tools. If none fit, omit 'tool' for LLM reasoning.")
        return "\n".join(lines)

    def list_local_tool_ids(self) -> List[str]:
        return [e.skill_id for e in self._skills.values() if e.tool_tier == ToolTier.LOCAL_LIGHT]

    def list_global_tool_ids(self) -> List[str]:
        return [e.skill_id for e in self._skills.values() if e.tool_tier == ToolTier.GLOBAL_HEAVY]

    def __len__(self) -> int:
        return len(self._skills)


# =============================================================================
# 便捷函数
# =============================================================================

def get_role_template(skill_id: str) -> Optional[Dict[str, Any]]:
    """旧接口兼容: 从全局注册表获取角色模板"""
    # 动态加载
    r = SkillsRegistry()
    r.discover_templates()
    tmpl = r.get_template(skill_id)
    return tmpl.to_dict() if tmpl else None
