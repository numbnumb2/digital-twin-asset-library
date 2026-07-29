"""
mas.config.config_manager
===========================
配置文件管理器。

负责:
- 从 mas/config/models.yaml 加载已配置的模型与 API Key
- 保存用户新增的模型配置
- 支持从环境变量自动读取 API Key
- 提供已配置模型的快速查询

配置文件格式 (models.yaml):
```yaml
default_model: deepseek/deepseek-chat

providers:
  deepseek:
    api_key: sk-xxxxxxxx
    base_url: https://api.deepseek.com/v1   # 可选，覆盖默认
  google:
    api_key: AIzaXXXX

models:
  - model_id: deepseek/deepseek-chat
  - model_id: deepseek/deepseek-reasoner
  - model_id: google/gemini-2.5-flash
  - model_id: custom/my-local-model        # 自定义模型需额外参数
    provider: openai
    model_name: my-model
    base_url: http://localhost:11434/v1
    api_key: ollama
    display_name: My Local Model
    context_window: 32000
    max_output_tokens: 4096
```
"""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

from mas.llm.models import (
    CostTier,
    ModelCapability,
    ModelSpec,
    SpeedTier,
)
from .model_catalog import (
    MODEL_CATALOG,
    PROVIDERS,
    CatalogEntry,
    ProviderInfo,
    get_catalog_entry,
    get_provider_info,
)


_logger = logging.getLogger("ConfigManager")

# 默认配置文件路径：mas 包所在目录下的 config/models.yaml
_DEFAULT_CONFIG_DIR = Path(__file__).parent
_DEFAULT_CONFIG_FILE = _DEFAULT_CONFIG_DIR / "models.yaml"


# =============================================================================
# YAML 文件读写 (不依赖 PyYAML，用简易解析器)
# =============================================================================

def _load_yaml_simple(path: Path) -> Dict[str, Any]:
    """
    简易 YAML 加载器（避免 PyYAML 依赖）。
    支持的格式：
    - 顶层键值对
    - 嵌套字典（缩进 2 空格）
    - 列表项 (- 开头)
    - 列表内嵌套字典 (- key: value)
    """
    if not path.exists():
        return {}

    text = path.read_text(encoding="utf-8")
    if not text.strip():
        return {}

    # 尝试用 PyYAML
    try:
        import yaml  # type: ignore
        return yaml.safe_load(text) or {}
    except ImportError:
        pass

    # 简易回退解析
    return _parse_simple_yaml(text)


def _parse_simple_yaml(text: str) -> Dict[str, Any]:
    """手写的简易 YAML 子集解析器"""
    result: Dict[str, Any] = {}
    current_section: Optional[str] = None
    current_list: Optional[List[Dict[str, str]]] = None
    current_dict: Optional[Dict[str, Any]] = None
    current_item: Optional[Dict[str, str]] = None

    for line in text.split("\n"):
        stripped = line.rstrip()
        if not stripped or stripped.startswith("#"):
            continue

        indent = len(line) - len(line.lstrip())

        # 顶层键
        if indent == 0 and ":" in stripped:
            # 保存之前的
            if current_list is not None and current_section:
                if current_item:
                    current_list.append(current_item)
                    current_item = None
                result[current_section] = current_list
            elif current_dict is not None and current_section:
                result[current_section] = current_dict

            key, _, val = stripped.partition(":")
            key = key.strip()
            val = val.strip()

            if val:
                result[key] = val
                current_section = None
                current_list = None
                current_dict = None
            else:
                current_section = key
                current_list = None
                current_dict = None
            continue

        if current_section is None:
            continue

        # 列表项
        if stripped.lstrip().startswith("- "):
            if current_list is None:
                current_list = []
            if current_item:
                current_list.append(current_item)
            content = stripped.lstrip()[2:].strip()
            if ":" in content:
                k, _, v = content.partition(":")
                current_item = {k.strip(): v.strip()}
            else:
                current_item = {"value": content}
            continue

        # 嵌套在列表项内的键值
        if current_item is not None and indent >= 4 and ":" in stripped:
            k, _, v = stripped.strip().partition(":")
            current_item[k.strip()] = v.strip()
            continue

        # 嵌套字典
        if indent >= 2 and ":" in stripped:
            if current_dict is None:
                current_dict = {}
            # 二级嵌套
            k, _, v = stripped.strip().partition(":")
            k = k.strip()
            v = v.strip()
            if v:
                # provider_id: {key: value}
                if current_section == "providers":
                    if k not in current_dict:
                        current_dict[k] = {}
                    # 这是直接值
                    current_dict[k] = v if not isinstance(current_dict.get(k), dict) else current_dict[k]
                else:
                    current_dict[k] = v
            else:
                # 二级节名
                if current_section == "providers":
                    current_dict[k] = {}
                    # 后续行会填充
            continue

        # 三级嵌套 (providers -> provider_id -> key: value)
        if indent >= 4 and ":" in stripped and current_dict is not None:
            k, _, v = stripped.strip().partition(":")
            # 找到最近的二级 key
            parent_keys = [pk for pk in current_dict if isinstance(current_dict[pk], dict)]
            if parent_keys:
                current_dict[parent_keys[-1]][k.strip()] = v.strip()

    # 收尾
    if current_list is not None and current_section:
        if current_item:
            current_list.append(current_item)
        result[current_section] = current_list
    elif current_dict is not None and current_section:
        result[current_section] = current_dict

    return result


def _dump_yaml_simple(data: Dict[str, Any], path: Path) -> None:
    """简易 YAML 写入"""
    # 尝试用 PyYAML
    try:
        import yaml  # type: ignore
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            yaml.dump(data, f, default_flow_style=False, allow_unicode=True, sort_keys=False)
        return
    except ImportError:
        pass

    # 手写序列化
    lines: List[str] = []
    lines.append(f"# MAS 模型配置文件 (Auto-generated)")
    lines.append(f"# 路径: {path}")
    lines.append("")

    for key, value in data.items():
        if isinstance(value, str):
            lines.append(f"{key}: {value}")
        elif isinstance(value, dict):
            lines.append(f"{key}:")
            for k2, v2 in value.items():
                if isinstance(v2, dict):
                    lines.append(f"  {k2}:")
                    for k3, v3 in v2.items():
                        lines.append(f"    {k3}: {v3}")
                else:
                    lines.append(f"  {k2}: {v2}")
        elif isinstance(value, list):
            lines.append(f"{key}:")
            for item in value:
                if isinstance(item, dict):
                    first = True
                    for k2, v2 in item.items():
                        if first:
                            lines.append(f"  - {k2}: {v2}")
                            first = False
                        else:
                            lines.append(f"    {k2}: {v2}")
                else:
                    lines.append(f"  - {item}")
        lines.append("")

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines), encoding="utf-8")


# =============================================================================
# 配置管理器
# =============================================================================

class ConfigManager:
    """
    模型配置管理器。

    职责:
    - 从 models.yaml 加载已配置的模型 (含 API Key)
    - 保存用户新增/修改的模型配置
    - 从环境变量自动读取 API Key
    - 将 CatalogEntry + API Key 组装为 ModelSpec
    """

    def __init__(self, config_path: Optional[Path] = None):
        self._config_path = config_path or _DEFAULT_CONFIG_FILE
        self._data: Dict[str, Any] = {}
        self._logger = logging.getLogger("ConfigManager")

    @property
    def config_path(self) -> Path:
        return self._config_path

    @property
    def config_exists(self) -> bool:
        return self._config_path.exists() and self._config_path.stat().st_size > 10

    # ─────────────────────────────────────────────────────────────
    # 加载
    # ─────────────────────────────────────────────────────────────

    def load(self) -> None:
        """从配置文件加载"""
        if not self._config_path.exists():
            self._logger.info(f"Config file not found: {self._config_path}")
            self._data = {}
            return
        self._data = _load_yaml_simple(self._config_path)
        n_models = len(self._data.get("models", []))
        self._logger.info(f"Config loaded: {n_models} model(s) from {self._config_path}")

    def save(self) -> None:
        """保存到配置文件"""
        _dump_yaml_simple(self._data, self._config_path)
        self._logger.info(f"Config saved to {self._config_path}")

    # ─────────────────────────────────────────────────────────────
    # 读取
    # ─────────────────────────────────────────────────────────────

    @property
    def default_model_id(self) -> Optional[str]:
        return self._data.get("default_model")  # type: ignore

    @default_model_id.setter
    def default_model_id(self, model_id: str) -> None:
        self._data["default_model"] = model_id

    def get_provider_api_key(self, provider_id: str) -> Optional[str]:
        """获取供应商 API Key（优先配置文件，其次环境变量）"""
        # 1. 从配置文件读
        providers_cfg = self._data.get("providers", {})
        if isinstance(providers_cfg, dict):
            pcfg = providers_cfg.get(provider_id, {})
            if isinstance(pcfg, dict):
                key = pcfg.get("api_key")
                if key:
                    return str(key)
            elif isinstance(pcfg, str):
                return pcfg  # 直接存的 key

        # 2. 从环境变量读
        pinfo = get_provider_info(provider_id)
        if pinfo:
            env_val = os.environ.get(pinfo.env_key_name)
            if env_val:
                return env_val

        return None

    def get_provider_base_url(self, provider_id: str) -> Optional[str]:
        """获取供应商自定义 base_url（如果有覆盖）"""
        providers_cfg = self._data.get("providers", {})
        if isinstance(providers_cfg, dict):
            pcfg = providers_cfg.get(provider_id, {})
            if isinstance(pcfg, dict):
                url = pcfg.get("base_url")
                if url:
                    return str(url)
        return None

    def get_configured_models(self) -> List[Dict[str, Any]]:
        """获取已配置的模型列表"""
        models = self._data.get("models", [])
        if isinstance(models, list):
            return models  # type: ignore
        return []

    # ─────────────────────────────────────────────────────────────
    # 写入
    # ─────────────────────────────────────────────────────────────

    def set_provider_key(self, provider_id: str, api_key: str, base_url: Optional[str] = None) -> None:
        """设置供应商 API Key"""
        if "providers" not in self._data:
            self._data["providers"] = {}
        providers = self._data["providers"]
        if not isinstance(providers, dict):
            providers = {}
            self._data["providers"] = providers

        pcfg: Dict[str, str] = {}
        existing = providers.get(provider_id)
        if isinstance(existing, dict):
            pcfg = existing
        providers[provider_id] = pcfg

        pcfg["api_key"] = api_key
        if base_url:
            pcfg["base_url"] = base_url

    def add_model(self, model_id: str, **overrides: Any) -> None:
        """添加一个模型到配置"""
        if "models" not in self._data:
            self._data["models"] = []
        models = self._data["models"]
        if not isinstance(models, list):
            models = []
            self._data["models"] = models

        # 检查是否已存在
        for m in models:
            if isinstance(m, dict) and m.get("model_id") == model_id:
                m.update(overrides)
                return

        entry: Dict[str, Any] = {"model_id": model_id}
        entry.update(overrides)
        models.append(entry)

    def remove_model(self, model_id: str) -> bool:
        """移除一个模型"""
        models = self._data.get("models", [])
        if not isinstance(models, list):
            return False
        before = len(models)
        self._data["models"] = [m for m in models if not (isinstance(m, dict) and m.get("model_id") == model_id)]
        return len(self._data["models"]) < before

    # ─────────────────────────────────────────────────────────────
    # 组装
    # ─────────────────────────────────────────────────────────────

    def build_model_specs(self) -> List[ModelSpec]:
        """
        将配置文件中的模型列表组装为 ModelSpec 对象。

        流程:
        1. 遍历 models 列表
        2. 如果 model_id 在 MODEL_CATALOG 中 → 用目录参数
        3. 否则 → 需要完整自定义参数
        4. 检查对应供应商有 API Key → 标记 is_available
        """
        specs: List[ModelSpec] = []
        configured_models = self.get_configured_models()

        for entry in configured_models:
            if not isinstance(entry, dict):
                continue

            model_id = entry.get("model_id", "")
            if not model_id:
                continue

            spec = self._build_one_spec(model_id, entry)
            if spec is not None:
                specs.append(spec)

        return specs

    def _build_one_spec(self, model_id: str, overrides: Dict[str, Any]) -> Optional[ModelSpec]:
        """构建单个 ModelSpec"""
        catalog = get_catalog_entry(model_id)

        if catalog is not None:
            # ── 目录模型：参数自动填充 ──
            provider_id = catalog.provider
            api_key = self.get_provider_api_key(provider_id)
            custom_url = overrides.get("base_url") or self.get_provider_base_url(provider_id)

            return ModelSpec(
                model_id=model_id,
                provider=provider_id,
                model_name=overrides.get("model_name", catalog.model_name),
                display_name=overrides.get("display_name", catalog.display_name),
                context_window=int(overrides.get("context_window", catalog.context_window)),
                max_output_tokens=int(overrides.get("max_output_tokens", catalog.max_output_tokens)),
                cost_tier=catalog.cost_tier,
                speed_tier=catalog.speed_tier,
                input_cost_per_1k=catalog.input_cost_per_1k,
                output_cost_per_1k=catalog.output_cost_per_1k,
                capabilities=catalog.capabilities,
                is_available=api_key is not None,
            )
        else:
            # ── 自定义模型：需要完整参数 ──
            provider_id = overrides.get("provider", "openai")
            api_key_direct = overrides.get("api_key")
            api_key = api_key_direct or self.get_provider_api_key(provider_id)

            model_name = overrides.get("model_name", model_id.split("/")[-1])
            display_name = overrides.get("display_name", model_name)

            ctx = int(overrides.get("context_window", 32_000))
            max_out = int(overrides.get("max_output_tokens", 4_096))

            return ModelSpec(
                model_id=model_id,
                provider=provider_id,
                model_name=model_name,
                display_name=display_name,
                context_window=ctx,
                max_output_tokens=max_out,
                cost_tier=CostTier.MEDIUM,
                speed_tier=SpeedTier.FAST,
                capabilities={ModelCapability.TEXT_GENERATION, ModelCapability.CODE_GENERATION,
                              ModelCapability.TOOL_USE, ModelCapability.STRUCTURED_OUTPUT},
                is_available=api_key is not None,
            )

    def build_provider_keys(self) -> Dict[str, str]:
        """收集所有已配置的 provider → api_key 映射"""
        keys: Dict[str, str] = {}
        configured_models = self.get_configured_models()

        # 从 models 中提取出涉及的 provider
        provider_ids: set[str] = set()
        for entry in configured_models:
            if not isinstance(entry, dict):
                continue
            mid = entry.get("model_id", "")
            cat = get_catalog_entry(mid)
            if cat:
                provider_ids.add(cat.provider)
            else:
                provider_ids.add(entry.get("provider", "openai"))

        # 为每个 provider 获取 key
        for pid in provider_ids:
            key = self.get_provider_api_key(pid)
            if key:
                keys[pid] = key

        return keys

    def build_provider_urls(self) -> Dict[str, str]:
        """收集所有已配置的 provider → base_url 映射"""
        urls: Dict[str, str] = {}
        configured_models = self.get_configured_models()

        provider_ids: set[str] = set()
        for entry in configured_models:
            if not isinstance(entry, dict):
                continue
            mid = entry.get("model_id", "")
            cat = get_catalog_entry(mid)
            if cat:
                provider_ids.add(cat.provider)
            custom_url = entry.get("base_url")
            if custom_url and isinstance(custom_url, str):
                pid = entry.get("provider") or (cat.provider if cat else "openai")
                urls[pid] = custom_url

        for pid in provider_ids:
            if pid not in urls:
                custom = self.get_provider_base_url(pid)
                if custom:
                    urls[pid] = custom

        return urls

    # ─────────────────────────────────────────────────────────────
    # MCP 服务器配置
    # ─────────────────────────────────────────────────────────────

    @property
    def mcp_config_path(self) -> Path:
        return self._config_path.parent / "mcp_servers.yaml"

    def get_mcp_servers(self) -> List[Dict[str, Any]]:
        """获取已配置的全局 MCP 服务器列表"""
        data = _load_yaml_simple(self.mcp_config_path)
        servers = data.get("servers", [])
        return servers if isinstance(servers, list) else []

    def add_mcp_server(
        self, name: str, command: str, tools: Optional[List[str]] = None,
    ) -> None:
        """添加全局 MCP 服务器"""
        data = _load_yaml_simple(self.mcp_config_path)
        servers = data.get("servers", [])
        if not isinstance(servers, list):
            servers = []

        # 去重
        servers = [s for s in servers if isinstance(s, dict) and s.get("name") != name]

        entry: Dict[str, Any] = {"name": name, "command": command}
        if tools:
            entry["tools"] = tools
        else:
            entry["tools"] = []
        servers.append(entry)

        data["servers"] = servers
        _dump_yaml_simple(data, self.mcp_config_path)
        self._logger.info(f"MCP server added: {name} ({command})")

    def remove_mcp_server(self, name: str) -> bool:
        """移除全局 MCP 服务器"""
        data = _load_yaml_simple(self.mcp_config_path)
        servers = data.get("servers", [])
        if not isinstance(servers, list):
            return False
        before = len(servers)
        servers = [s for s in servers if isinstance(s, dict) and s.get("name") != name]
        if len(servers) == before:
            return False
        data["servers"] = servers
        _dump_yaml_simple(data, self.mcp_config_path)
        self._logger.info(f"MCP server removed: {name}")
        return True

