// 场景数据源类型定义

import * as THREE from 'three'

export type DataSourceStatus = 
  | 'disconnected' 
  | 'connecting' 
  | 'connected' 
  | 'error'

export type DataSourceType = 
  | 'threejs'      // Three.js 场景
  | 'websocket'    // WebSocket 实时流
  | 'canvas'       // Canvas 2D
  | 'video'        // 视频流
  | 'image'        // 静态图像

export interface SceneDataSourceConfig {
  sceneId: string
  autoReconnect?: boolean
  reconnectInterval?: number
}

// ==================== WebSocket 数据源扩展 ====================

export interface WebSocketDataSourceConfig extends SceneDataSourceConfig {
  url: string
  reconnectInterval?: number    // 重连间隔（毫秒）
  heartbeatInterval?: number    // 心跳间隔（毫秒）
  maxReconnectAttempts?: number // 最大重连次数
}

// JSON 帧数据格式
export interface SceneFrameData {
  type: 'frame'
  timestamp: number
  data: {
    image?: string           // Base64 编码图像
    objects?: SceneObjectData[]
    camera?: CameraState
    metadata?: Record<string, any>
  }
}

// 场景对象数据（从后端接收）
export interface SceneObjectData {
  id: string
  type: string
  position: { x: number; y: number; z: number }
  rotation: { x: number; y: number; z: number }
  scale: { x: number; y: number; z: number }
  properties?: Record<string, any>
}

// 相机状态
export interface CameraState {
  position: { x: number; y: number; z: number }
  rotation: { x: number; y: number; z: number }
  fov?: number
  zoom?: number
}

// 控制命令
export interface ControlCommand {
  type: 'camera' | 'scene' | 'custom'
  action: string
  params: Record<string, any>
  timestamp: number
  requestId?: string  // 可选的请求 ID，用于追踪响应
}

// WebSocket 消息类型
export type WebSocketMessage = 
  | SceneFrameData
  | ControlCommand
  | { type: 'heartbeat'; timestamp: number }
  | { type: 'error'; message: string; code?: string }

export interface RenderContext {
  scene: THREE.Scene
  camera: THREE.Camera
  renderer: THREE.WebGLRenderer
  deltaTime: number
  elapsedTime: number
}

export interface SceneDataSource {
  readonly type: DataSourceType
  readonly status: DataSourceStatus
  
  // 生命周期方法
  connect(): Promise<void>
  disconnect(): void
  reconnect(): Promise<void>
  
  // 渲染回调 - 由 SceneViewer 提供
  onFrame?: (context: RenderContext) => void
  onError?: (error: Error) => void
  onStatusChange?: (status: DataSourceStatus) => void
}

export interface SceneObject {
  mesh: THREE.Object3D
  update?: (deltaTime: number, elapsedTime: number) => void
}
