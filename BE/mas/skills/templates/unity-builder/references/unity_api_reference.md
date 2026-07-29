# Unity 数字孪生基座 API 参考

## 通信架构
```
MAS Agent → agent_comm (HTTP POST) → 数字孪生基座服务 → Unity 引擎
```

## API 端点
```
POST http://<服务IP>:8000/api/v1/execute_task
```

## 请求格式
```json
{
  "instruction": "自然语言指令 (中英文均可)",
  "scene_id": "场景标识 (如 TeamTest_001)",
  "domain": "领域: PowerGrid | Factory | General"
}
```

## 响应格式
```json
{
  "scene_id": "TeamTest_001",
  "final_scene_state": "场景当前状态的文本描述",
  "execution_log": ["步骤1结果", "步骤2结果"]
}
```

## agent_comm 调用模板
```json
[TOOL_CALL]: {"tool": "agent_comm", "params": {
  "url": "http://<IP>:8000/api/v1/execute_task",
  "payload": {
    "instruction": "在坐标(0,0,0)处生成一个风电变压器，在(50,0,0)处生成枢纽变压器并连线",
    "scene_id": "TeamTest_001",
    "domain": "PowerGrid"
  }
}}
```

## 坐标规划参考
| 区域 | X 范围 | Z 范围 | 说明 |
|------|--------|--------|------|
| 工厂产线 | 0~50 | -10~10 | 沿 X 轴布局 |
| 风电区 | -80~-30 | 0~80 | 左侧区域 |
| 光伏区 | -80~-30 | -80~0 | 左下区域 |
| 输电走廊 | -10~60 | 25~35 | Z≈30 水平走廊 |
| 城市负荷 | 60~100 | 20~40 | 右侧区域 |
