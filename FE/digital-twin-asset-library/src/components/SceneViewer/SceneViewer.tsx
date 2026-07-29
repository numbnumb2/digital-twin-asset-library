// 场景视图主组件 - 可扩展的场景渲染容器

'use client'

import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import dynamic from 'next/dynamic'
import type { DataSourceStatus, SceneDataSource, WebSocketDataSource } from '@/lib/data-sources'
import type { DataSourceType } from '@/lib/data-sources/types'
import { SceneOverlay } from './SceneOverlay'
import { LoadingOverlay } from './LoadingOverlay'

// 动态导入 SceneCanvas（Three.js 渲染），避免服务端加载
const SceneCanvas = dynamic(
  () => import('./SceneCanvas').then(mod => mod.SceneCanvas),
  { 
    ssr: false,
    loading: () => <div className="w-full h-full bg-[#1a1a2e]" />
  }
)

// 动态导入 ImageCanvas（图像帧渲染）
const ImageCanvas = dynamic(
  () => import('./ImageCanvas').then(mod => mod.ImageCanvas),
  { 
    ssr: false,
    loading: () => <div className="w-full h-full bg-[#1a1a2e]" />
  }
)

import { UnityStreamViewer } from './UnityStreamViewer'

export interface SceneViewerProps {
  // 场景 ID - 用于获取对应数据源
  sceneId: string
  
  // 数据源实例（可选，不传则使用默认 MockDataSource）
  dataSource?: SceneDataSource
  
  // 数据源类型（可选，用于 WebSocket 自动创建）
  dataSourceType?: DataSourceType
  
  // WebSocket URL（当 dataSourceType='websocket' 时使用）
  webSocketUrl?: string
  
  // 尺寸
  width?: string | number
  height?: string | number
  
  // 是否显示控制栏
  showControls?: boolean
  
  // 是否显示状态信息
  showStatus?: boolean
  
  // 全屏时是否显示叠加层
  showOverlayInFullscreen?: boolean
  
  // 自定义叠加组件
  overlayContent?: React.ReactNode
  
  // 事件回调
  onConnect?: () => void
  onDisconnect?: () => void
  onError?: (error: Error) => void
  onFrameData?: (frame: any) => void  // WebSocket 帧数据回调
  
  // 样式
  className?: string
}

export function SceneViewer({
  sceneId,
  dataSource: externalDataSource,
  dataSourceType = 'threejs',
  webSocketUrl,
  width = '100%',
  height = '400px',
  showControls = true,
  showStatus = true,
  showOverlayInFullscreen = true,
  overlayContent,
  onConnect,
  onDisconnect,
  onError,
  onFrameData,
  className
}: SceneViewerProps) {
  // 状态
  const [status, setStatus] = useState<DataSourceStatus>('disconnected')
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [fps, setFps] = useState<number | undefined>()
  const [isReady, setIsReady] = useState(false)
  const [dsType, setDsType] = useState<DataSourceType>('threejs')
  
  // Refs
  const containerRef = useRef<HTMLDivElement>(null)
  const canvasContainerRef = useRef<HTMLDivElement>(null)
  const dataSourceRef = useRef<SceneDataSource | null>(null)
  
  // 动态创建数据源实例（仅在客户端）
  useEffect(() => {
    if (externalDataSource) {
      dataSourceRef.current = externalDataSource
      setDsType(externalDataSource.type)
      setStatus('connected')
      return
    }

    // 根据类型创建数据源
    if (dataSourceType === 'websocket' && webSocketUrl) {
      // WebSocket 数据源
      import('@/lib/data-sources').then(({ WebSocketDataSource }) => {
        const ds = new WebSocketDataSource({
          sceneId,
          url: webSocketUrl,
          autoReconnect: true,
          reconnectInterval: 3000,
          heartbeatInterval: 30000
        })
        
        ds.onStatusChange = (newStatus) => {
          setStatus(newStatus)
          if (newStatus === 'connected') {
            onConnect?.()
          } else if (newStatus === 'disconnected') {
            onDisconnect?.()
          }
        }
        
        ds.onError = (error) => {
          onError?.(error)
        }
        
        // 帧数据回调
        if (onFrameData) {
          ds.onFrameData = onFrameData
        }
        
        dataSourceRef.current = ds
        setDsType('websocket')
        
        // 连接数据源
        ds.connect().catch(error => {
          console.error('Failed to connect WebSocket:', error)
        })
      })
    } else {
      // 默认 MockDataSource（Three.js）
      import('@/lib/data-sources').then(({ MockDataSource }) => {
        const ds = new MockDataSource({ sceneId })
        ds.onStatusChange = (newStatus) => {
          setStatus(newStatus)
          if (newStatus === 'connected') {
            onConnect?.()
          } else if (newStatus === 'disconnected') {
            onDisconnect?.()
          }
        }
        ds.onError = (error) => {
          onError?.(error)
        }
        dataSourceRef.current = ds
        setDsType('threejs')
        
        // 连接数据源
        ds.connect().catch(error => {
          console.error('Failed to connect data source:', error)
        })
      })
    }
    
    return () => {
      dataSourceRef.current?.disconnect()
    }
  }, [sceneId, externalDataSource, dataSourceType, webSocketUrl, onConnect, onDisconnect, onError, onFrameData])
  
  // 全屏控制
  const toggleFullscreen = useCallback(() => {
    if (!containerRef.current) return
    
    if (!isFullscreen) {
      if (containerRef.current.requestFullscreen) {
        containerRef.current.requestFullscreen()
      }
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen()
      }
    }
  }, [isFullscreen])
  
  // 监听全屏变化
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement)
    }
    
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
    }
  }, [])
  
  // 刷新连接
  const handleRefresh = useCallback(async () => {
    try {
      setIsReady(false)
      await dataSourceRef.current?.reconnect()
    } catch (error) {
      console.error('Failed to reconnect:', error)
    }
  }, [])
  
  // 缩放控制（传递给子组件）
  const zoomInRef = useRef<(() => void) | null>(null)
  const zoomOutRef = useRef<(() => void) | null>(null)
  const resetViewRef = useRef<(() => void) | null>(null)
  
  // 准备状态
  const isLoading = status === 'connecting' || status === 'disconnected'
  const isConnected = status === 'connected'
  
  // 计算样式
  const containerStyle = useMemo(() => ({
    width: typeof width === 'number' ? `${width}px` : width,
    height: isFullscreen ? '100vh' : (typeof height === 'number' ? `${height}px` : height)
  }), [width, height, isFullscreen])
  
  // 获取数据源（用于传递给 SceneCanvas）
  const dataSource = dataSourceRef.current
  
  // 云渲染强制开启开关（用于测试）
  const useCloudRendering = dataSourceType === 'websocket'

  return (
    <div
      ref={containerRef}
      className={`
        relative overflow-hidden rounded-2xl
        bg-[#0D0D0F]
        border border-white/10 
        transition-all duration-300
        ${isFullscreen ? 'fixed inset-0 z-50 rounded-none' : ''}
        ${className || ''}
      `}
      style={containerStyle}
    >
      {/* 渲染容器 - 根据数据源类型选择渲染组件 */}
      <div ref={canvasContainerRef} className="w-full h-full">
        {useCloudRendering ? (
          <UnityStreamViewer />
        ) : (
          isConnected && dataSource && (
            <SceneCanvas
              dataSource={dataSource as any}
              onReady={() => setIsReady(true)}
              onFPSUpdate={setFps}
            />
          )
        )}
      </div>
      
      {/* 加载动画 */}
      {isLoading && <LoadingOverlay />}
      
      {/* 叠加层 */}
      {(!isFullscreen || showOverlayInFullscreen) && isReady && (
        <SceneOverlay
          status={status}
          fps={fps}
          isFullscreen={isFullscreen}
          isConnected={isConnected}
          showControls={showControls}
          showStatus={showStatus}
          onToggleFullscreen={toggleFullscreen}
          onRefresh={handleRefresh}
          onZoomIn={zoomInRef.current || undefined}
          onZoomOut={zoomOutRef.current || undefined}
          onResetView={resetViewRef.current || undefined}
        >
          {overlayContent}
        </SceneOverlay>
      )}
    </div>
  )
}
