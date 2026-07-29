# // File path: mas/db/models.py
from __future__ import annotations

import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy import String, Boolean, JSON, Float, Integer, Text, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column

from mas.db.database import Base


class SysUser(Base):
    """
    系统用户模型
    
    管理用户的登录凭据和基本状态。
    """
    __tablename__ = "sys_user"

    username: Mapped[str] = mapped_column(String(50), unique=True, nullable=False, comment="用户名")
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False, comment="密码哈希")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, comment="账号是否激活")
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, comment="软删除标记")


class SysWorkspace(Base):
    """
    系统工作空间模型
    
    多租户或多项目的逻辑隔离单元。
    """
    __tablename__ = "sys_workspace"

    name: Mapped[str] = mapped_column(String(100), nullable=False, comment="工作空间名称")
    description: Mapped[Optional[str]] = mapped_column(String(500), nullable=True, comment="工作空间描述")
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, comment="软删除标记")


class AssetDictionary(Base):
    """
    资产字典模型
    
    定义数字孪生资产的元数据和能力架构。
    """
    __tablename__ = "asset_dictionary"

    asset_name: Mapped[str] = mapped_column(String(100), nullable=False, comment="资产名称")
    category: Mapped[str] = mapped_column(String(50), nullable=False, comment="分类")
    description: Mapped[Optional[str]] = mapped_column(String(500), nullable=True, comment="资产描述")
    domain: Mapped[str] = mapped_column(String(50), nullable=False, comment="领域")
    sub_system: Mapped[str] = mapped_column(String(50), nullable=False, comment="子系统")
    tool_type: Mapped[str] = mapped_column(String(50), nullable=False, comment="工具类型")
    
    # JSON 字段定义架构
    ports_schema: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, comment="端口架构配置")
    parameters_schema: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, comment="参数架构配置")
    action_list: Mapped[List[Dict[str, Any]]] = mapped_column(JSON, default=list, comment="可用动作列表")
    
    resource_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True, comment="资源文件 URL")
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, comment="软删除标记")


class SceneTemplate(Base):
    """
    场景模板模型
    
    工作空间下的场景定义，包含环境配置。
    """
    __tablename__ = "scene_template"

    workspace_id: Mapped[str] = mapped_column(ForeignKey("sys_workspace.id"), nullable=False, comment="所属工作空间 ID")
    name: Mapped[str] = mapped_column(String(100), nullable=False, comment="场景名称")
    environment_config: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, comment="环境配置 (JSON)")
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, comment="软删除标记")


class SceneWaypoint(Base):
    """
    场景路点模型
    
    定义场景中的空间坐标点。
    """
    __tablename__ = "scene_waypoint"

    scene_id: Mapped[str] = mapped_column(ForeignKey("scene_template.id"), nullable=False, comment="所属场景 ID")
    point_name: Mapped[str] = mapped_column(String(100), nullable=False, comment="路点名称")
    position_x: Mapped[float] = mapped_column(Float, default=0.0, comment="X 坐标")
    position_y: Mapped[float] = mapped_column(Float, default=0.0, comment="Y 坐标")
    position_z: Mapped[float] = mapped_column(Float, default=0.0, comment="Z 坐标")


class TwinInstance(Base):
    """
    孪生实例模型
    
    场景中具体化的资产实例，记录其实时状态和空间信息。
    """
    __tablename__ = "twin_instance"

    scene_id: Mapped[str] = mapped_column(ForeignKey("scene_template.id"), nullable=False, comment="所属场景 ID")
    asset_id: Mapped[str] = mapped_column(ForeignKey("asset_dictionary.id"), nullable=False, comment="资产模板 ID")
    
    # 空间状态
    position_x: Mapped[float] = mapped_column(Float, default=0.0)
    position_y: Mapped[float] = mapped_column(Float, default=0.0)
    position_z: Mapped[float] = mapped_column(Float, default=0.0)
    rotation_x: Mapped[float] = mapped_column(Float, default=0.0)
    rotation_y: Mapped[float] = mapped_column(Float, default=0.0)
    rotation_z: Mapped[float] = mapped_column(Float, default=0.0)
    scale_x: Mapped[float] = mapped_column(Float, default=1.0)
    scale_y: Mapped[float] = mapped_column(Float, default=1.0)
    scale_z: Mapped[float] = mapped_column(Float, default=1.0)
    
    bounds_size: Mapped[Dict[str, float]] = mapped_column(JSON, default=dict, comment="边界尺寸")
    y_max: Mapped[float] = mapped_column(Float, default=0.0, comment="最大高度")
    
    # 运行状态
    is_powered: Mapped[bool] = mapped_column(Boolean, default=False, comment="是否上电")
    current_params: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, comment="当前运行参数")


class TwinInstancePort(Base):
    """
    孪生实例端口模型
    
    管理实例之间的物理或逻辑连接端口。
    """
    __tablename__ = "twin_instance_port"

    # 特殊说明：此表主键使用 INT 自增
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True, comment="自增主键")
    instance_id: Mapped[str] = mapped_column(ForeignKey("twin_instance.id"), nullable=False, comment="所属实例 ID")
    port_name: Mapped[str] = mapped_column(String(100), nullable=False, comment="端口名称")
    direction: Mapped[str] = mapped_column(String(20), comment="端口方向 (INPUT/OUTPUT)")
    port_group_id: Mapped[int] = mapped_column(Integer, default=0, comment="端口组 ID")
    port_index: Mapped[int] = mapped_column(Integer, default=0, comment="端口索引")
    is_occupied: Mapped[bool] = mapped_column(Boolean, default=False, comment="是否被占用")
    connected_to_port_id: Mapped[Optional[int]] = mapped_column(Integer, nullable=True, comment="连接的对端端口 ID")


class TwinCommandQueue(Base):
    """
    孪生命令队列模型
    
    异步控制指令的下发与响应追踪。
    """
    __tablename__ = "twin_command_queue"

    instance_id: Mapped[str] = mapped_column(ForeignKey("twin_instance.id"), nullable=False, comment="目标实例 ID")
    command_type: Mapped[str] = mapped_column(String(50), nullable=False, comment="命令类型")
    payload: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, comment="指令载荷")
    status: Mapped[str] = mapped_column(String(20), default="PENDING", comment="状态 (PENDING/EXECUTING/DONE/FAILED)")
    response_data: Mapped[Dict[str, Any]] = mapped_column(JSON, default=dict, comment="响应数据")
    error_message: Mapped[Optional[str]] = mapped_column(String(500), nullable=True, comment="错误信息")


class LlmAgent(Base):
    """
    LLM 智能体定义模型
    
    配置 Agent 的人格、角色和模型参数。
    """
    __tablename__ = "llm_agent"

    name: Mapped[str] = mapped_column(String(100), nullable=False, comment="Agent 名称")
    role_prompt: Mapped[str] = mapped_column(Text, nullable=False, comment="系统角色提示词")
    model_name: Mapped[str] = mapped_column(String(100), nullable=False, comment="使用的模型名称")
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, comment="软删除标记")


class LlmSession(Base):
    """
    LLM 对话会话模型
    
    管理用户、智能体与特定场景的交互会话。
    """
    __tablename__ = "llm_session"

    user_id: Mapped[str] = mapped_column(ForeignKey("sys_user.id"), nullable=False, comment="用户 ID")
    agent_id: Mapped[str] = mapped_column(ForeignKey("llm_agent.id"), nullable=False, comment="智能体 ID")
    scene_id: Mapped[Optional[str]] = mapped_column(ForeignKey("scene_template.id"), nullable=True, comment="场景 ID")
    is_deleted: Mapped[bool] = mapped_column(Boolean, default=False, comment="软删除标记")


class LlmChatHistory(Base):
    """
    LLM 对话历史记录模型
    
    持久化存储每一轮对话的内容。
    """
    __tablename__ = "llm_chat_history"

    session_id: Mapped[str] = mapped_column(ForeignKey("llm_session.id"), nullable=False, comment="所属会话 ID")
    role: Mapped[str] = mapped_column(String(20), nullable=False, comment="角色 (system/user/assistant)")
    content: Mapped[str] = mapped_column(Text, nullable=False, comment="对话内容")
