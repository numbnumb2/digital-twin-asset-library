// WebSocket 指令监听与控制 Hook

'use client'

import { useState, useEffect, useCallback, useRef } from 'react'

export interface WebSocketEvent {
  topic: string
  action: string
  targetId?: string
  color?: string
  value?: any
  timestamp: number
}

export interface UseWebSocketOptions {
  url?: string
  autoReconnect?: boolean
  mockEnabled?: boolean
}

export function useWebSocketControls(options: UseWebSocketOptions = {}) {
  const {
    url = process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:8000/ws',
    autoReconnect = true,
    mockEnabled = true,
  } = options

  const [isConnected, setIsConnected] = useState(false)
  const [latestMessage, setLatestMessage] = useState<WebSocketEvent | null>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const reconnectAttemptsRef = useRef(0)
  const mockIntervalRef = useRef<NodeJS.Timeout | null>(null)

  // 处理消息分发
  const handleMessage = useCallback((data: string) => {
    try {
      const message = JSON.parse(data)
      setLatestMessage({
        ...message,
        timestamp: Date.now(),
      })
    } catch (e) {
      console.error('WebSocket 消息解析失败:', e)
    }
  }, [])

  // 启动模拟数据（兜底策略）
  const startMocking = useCallback(() => {
    if (!mockEnabled || mockIntervalRef.current) return
    
    console.warn('WebSocket 连接失败，已启用前端离线模拟指令模式')
    
    mockIntervalRef.current = setInterval(() => {
      const mockEvents: WebSocketEvent[] = [
        { topic: 'equipment_status', action: 'alert', targetId: 'device_01', color: '#ff0000', timestamp: Date.now() },
        { topic: 'equipment_status', action: 'normal', targetId: 'device_01', color: '#3b82f6', timestamp: Date.now() },
        { topic: 'scene_control', action: 'rotate', value: 45, timestamp: Date.now() },
      ]
      
      const randomEvent = mockEvents[Math.floor(Math.random() * mockEvents.length)]
      setLatestMessage(randomEvent)
    }, 10000) // 每 10 秒发送一次模拟指令
  }, [mockEnabled])

  const stopMocking = useCallback(() => {
    if (mockIntervalRef.current) {
      clearInterval(mockIntervalRef.current)
      mockIntervalRef.current = null
    }
  }, [])

  // 建立连接逻辑
  const connect = useCallback(() => {
    try {
      if (wsRef.current?.readyState === WebSocket.OPEN) return

      console.log(`正在连接 WebSocket: ${url}...`)
      const ws = new WebSocket(url)
      wsRef.current = ws

      ws.onopen = () => {
        console.log('✅ WebSocket 连接已建立')
        setIsConnected(true)
        reconnectAttemptsRef.current = 0
        stopMocking()
      }

      ws.onmessage = (event) => {
        handleMessage(event.data)
      }

      ws.onerror = (error) => {
        console.warn('❌ WebSocket 发生错误')
        setIsConnected(false)
      }

      ws.onclose = () => {
        setIsConnected(false)
        wsRef.current = null
        
        if (autoReconnect) {
          const delay = Math.min(3000 * Math.pow(2, reconnectAttemptsRef.current), 30000)
          console.log(`WebSocket 连接关闭，将在 ${delay}ms 后尝试重连...`)
          setTimeout(connect, delay)
          reconnectAttemptsRef.current++
        }
        
        // 只有在没有成功连接且重试几次后才启动模拟，或者立即启动
        if (reconnectAttemptsRef.current > 0) {
          startMocking()
        }
      }
    } catch (e) {
      console.error('WebSocket 初始化失败:', e)
      startMocking()
    }
  }, [url, autoReconnect, handleMessage, startMocking, stopMocking])

  useEffect(() => {
    connect()
    return () => {
      if (wsRef.current) {
        wsRef.current.close()
      }
      stopMocking()
    }
  }, [connect, stopMocking])

  // 发送指令方法
  const sendCommand = useCallback((command: any) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(command))
      return true
    }
    return false
  }, [])

  return {
    isConnected,
    latestMessage,
    sendCommand
  }
}
