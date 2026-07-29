// WebSocket 数据源 - 实时场景流传输与双向控制
// 支持 JSON 帧数据接收和相机控制命令发送

import { 
  SceneDataSource, 
  WebSocketDataSourceConfig, 
  DataSourceStatus, 
  DataSourceType,
  SceneFrameData,
  ControlCommand,
  WebSocketMessage
} from './types'

export class WebSocketDataSource implements SceneDataSource {
  readonly type: DataSourceType = 'websocket'
  
  private _status: DataSourceStatus = 'disconnected'
  private config: Required<WebSocketDataSourceConfig>
  private ws: WebSocket | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  private reconnectAttempts = 0
  private messageQueue: ControlCommand[] = []
  
  // 最新帧数据
  private _latestFrame: SceneFrameData | null = null
  
  // 回调
  onFrame?: (context: any) => void
  onError?: (error: Error) => void
  onStatusChange?: (status: DataSourceStatus) => void
  
  // 帧数据回调
  onFrameData?: (frame: SceneFrameData) => void
  
  get status(): DataSourceStatus {
    return this._status
  }
  
  get latestFrame(): SceneFrameData | null {
    return this._latestFrame
  }
  
  get isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN
  }
  
  constructor(config: WebSocketDataSourceConfig) {
    this.config = {
      sceneId: config.sceneId,
      url: config.url,
      autoReconnect: config.autoReconnect ?? true,
      reconnectInterval: config.reconnectInterval ?? 3000,
      heartbeatInterval: config.heartbeatInterval ?? 30000,
      maxReconnectAttempts: config.maxReconnectAttempts ?? 10
    }
  }
  
  private setStatus(status: DataSourceStatus) {
    if (this._status !== status) {
      this._status = status
      this.onStatusChange?.(status)
    }
  }
  
  async connect(): Promise<void> {
    if (this.isConnected) {
      return
    }
    
    this.setStatus('connecting')
    this.reconnectAttempts = 0
    
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.config.url)
        
        this.ws.onopen = () => {
          this.setStatus('connected')
          this.reconnectAttempts = 0
          this.startHeartbeat()
          this.flushMessageQueue()
          resolve()
        }
        
        this.ws.onmessage = (event) => {
          this.handleMessage(event.data)
        }
        
        this.ws.onerror = (error) => {
          console.error('WebSocket error:', error)
          this.setStatus('error')
          this.onError?.(new Error('WebSocket connection error'))
        }
        
        this.ws.onclose = (event) => {
          this.stopHeartbeat()
          this.setStatus('disconnected')
          
          if (this.config.autoReconnect && this.reconnectAttempts < this.config.maxReconnectAttempts) {
            this.scheduleReconnect()
          }
        }
        
        // 连接超时处理
        setTimeout(() => {
          if (this._status === 'connecting') {
            this.ws?.close()
            reject(new Error('Connection timeout'))
          }
        }, 10000)
        
      } catch (error) {
        this.setStatus('error')
        reject(error)
      }
    })
  }
  
  disconnect(): void {
    this.stopHeartbeat()
    this.clearReconnectTimer()
    
    if (this.ws) {
      this.ws.close(1000, 'Client disconnect')
      this.ws = null
    }
    
    this._latestFrame = null
    this.messageQueue = []
    this.setStatus('disconnected')
  }
  
  async reconnect(): Promise<void> {
    this.disconnect()
    await new Promise(resolve => setTimeout(resolve, 100))
    await this.connect()
  }
  
  private scheduleReconnect(): void {
    if (this.reconnectTimer) return
    
    this.reconnectAttempts++
    const delay = Math.min(
      this.config.reconnectInterval * Math.pow(2, this.reconnectAttempts - 1),
      30000 // 最大 30 秒
    )
    
    console.log(`Scheduling reconnect attempt ${this.reconnectAttempts} in ${delay}ms`)
    
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      this.connect().catch(err => {
        console.error('Reconnect failed:', err)
      })
    }, delay)
  }
  
  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }
  
  private startHeartbeat(): void {
    this.stopHeartbeat()
    
    this.heartbeatTimer = setInterval(() => {
      if (this.isConnected) {
        this.ws?.send(JSON.stringify({
          type: 'heartbeat',
          timestamp: Date.now()
        }))
      }
    }, this.config.heartbeatInterval)
  }
  
  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
  }
  
  private handleMessage(data: string): void {
    try {
      const message: WebSocketMessage = JSON.parse(data)
      
      switch (message.type) {
        case 'frame':
          this._latestFrame = message
          this.onFrameData?.(message)
          break
          
        case 'error':
          this.onError?.(new Error(message.message))
          break
          
        case 'heartbeat':
          // 心跳响应，无需处理
          break
          
        default:
          console.warn('Unknown message type:', message)
      }
    } catch (error) {
      console.error('Failed to parse message:', error)
    }
  }
  
  // 发送控制命令
  sendCommand(command: Omit<ControlCommand, 'timestamp'>): boolean {
    const fullCommand: ControlCommand = {
      ...command,
      timestamp: Date.now()
    }
    
    if (this.isConnected) {
      this.ws?.send(JSON.stringify(fullCommand))
      return true
    } else {
      // 连接未就绪，加入队列
      this.messageQueue.push(fullCommand)
      return false
    }
  }
  
  // 发送相机控制命令
  sendCameraControl(action: string, params: ControlCommand['params']): boolean {
    return this.sendCommand({
      type: 'camera',
      action,
      params
    })
  }
  
  // 发送场景控制命令
  sendSceneControl(action: string, params: ControlCommand['params'] = {}): boolean {
    return this.sendCommand({
      type: 'scene',
      action,
      params
    })
  }
  
  // 刷新消息队列
  private flushMessageQueue(): void {
    while (this.messageQueue.length > 0 && this.isConnected) {
      const command = this.messageQueue.shift()
      if (command) {
        this.ws?.send(JSON.stringify(command))
      }
    }
  }
  
  // 初始化场景（WebSocket 数据源不需要此方法）
  initializeScene(): void {
    // WebSocket 数据源使用 ImageCanvas 渲染，无需初始化 Three.js 场景
  }
  
  // 更新（由外部调用）
  update(): void {
    // 帧数据通过 onFrameData 回调传递，此处无需处理
  }
}
