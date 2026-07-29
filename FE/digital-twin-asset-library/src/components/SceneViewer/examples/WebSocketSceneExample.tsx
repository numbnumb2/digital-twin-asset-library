// WebSocket 场景查看器示例
// 展示如何使用 WebSocketDataSource 实现实时场景流和双向控制

'use client'

import { useCallback, useState } from 'react'
import { SceneViewer } from '@/components/SceneViewer/SceneViewer'
import { useWebSocketControls, useSceneControl } from '@/components/SceneViewer/hooks/useWebSocketControls'
import type { WebSocketDataSource } from '@/lib/data-sources'
import type { SceneFrameData } from '@/lib/data-sources/types'

interface WebSocketSceneExampleProps {
  webSocketUrl: string
  sceneId: string
}

export function WebSocketSceneExample({ webSocketUrl, sceneId }: WebSocketSceneExampleProps) {
  const [dataSource, setDataSource] = useState<WebSocketDataSource | null>(null)
  const [lastFrame, setLastFrame] = useState<SceneFrameData | null>(null)
  
  // 相机控制
  const cameraControls = useWebSocketControls({
    dataSource,
    enabled: true,
    throttleMs: 50  // 20 FPS 节流
  })
  
  // 场景控制
  const sceneControls = useSceneControl({
    dataSource,
    enabled: true
  })
  
  // 帧数据回调
  const handleFrameData = useCallback((frame: SceneFrameData) => {
    setLastFrame(frame)
  }, [])
  
  // 连接成功回调
  const handleConnect = useCallback(() => {
    console.log('WebSocket connected')
  }, [])
  
  // 断开连接回调
  const handleDisconnect = useCallback(() => {
    console.log('WebSocket disconnected')
  }, [])
  
  // 错误回调
  const handleError = useCallback((error: Error) => {
    console.error('WebSocket error:', error)
  }, [])
  
  return (
    <div className="flex flex-col gap-4">
      {/* 场景查看器 */}
      <SceneViewer
        sceneId={sceneId}
        dataSourceType="websocket"
        webSocketUrl={webSocketUrl}
        width="100%"
        height={500}
        showControls={true}
        showStatus={true}
        onConnect={handleConnect}
        onDisconnect={handleDisconnect}
        onError={handleError}
        onFrameData={handleFrameData}
      />
      
      {/* 控制面板 */}
      <div className="bg-[#252530]/80 backdrop-blur-sm rounded-xl border border-white/10 p-4">
        <h3 className="text-white font-medium mb-3">WebSocket 控制面板</h3>
        
        {/* 相机控制 */}
        <div className="mb-4">
          <h4 className="text-gray-400 text-sm mb-2">相机控制</h4>
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => cameraControls.updatePosition({ x: 0, y: 5, z: 10 })}
              className="px-3 py-1.5 bg-purple-500/20 text-purple-400 rounded-lg text-sm hover:bg-purple-500/30"
            >
              俯视
            </button>
            <button
              onClick={() => cameraControls.updatePosition({ x: 10, y: 2, z: 0 })}
              className="px-3 py-1.5 bg-purple-500/20 text-purple-400 rounded-lg text-sm hover:bg-purple-500/30"
            >
              侧面
            </button>
            <button
              onClick={() => cameraControls.resetCamera()}
              className="px-3 py-1.5 bg-gray-500/20 text-gray-400 rounded-lg text-sm hover:bg-gray-500/30"
            >
              重置
            </button>
          </div>
        </div>
        
        {/* 场景控制 */}
        <div className="mb-4">
          <h4 className="text-gray-400 text-sm mb-2">场景控制</h4>
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => sceneControls.play()}
              className="px-3 py-1.5 bg-green-500/20 text-green-400 rounded-lg text-sm hover:bg-green-500/30"
            >
              播放
            </button>
            <button
              onClick={() => sceneControls.pause()}
              className="px-3 py-1.5 bg-yellow-500/20 text-yellow-400 rounded-lg text-sm hover:bg-yellow-500/30"
            >
              暂停
            </button>
            <button
              onClick={() => sceneControls.stop()}
              className="px-3 py-1.5 bg-red-500/20 text-red-400 rounded-lg text-sm hover:bg-red-500/30"
            >
              停止
            </button>
            <button
              onClick={() => sceneControls.reset()}
              className="px-3 py-1.5 bg-gray-500/20 text-gray-400 rounded-lg text-sm hover:bg-gray-500/30"
            >
              重置
            </button>
          </div>
        </div>
        
        {/* 速度控制 */}
        <div>
          <h4 className="text-gray-400 text-sm mb-2">播放速度</h4>
          <div className="flex gap-2 flex-wrap">
            <button
              onClick={() => sceneControls.setSpeed(0.5)}
              className="px-3 py-1.5 bg-blue-500/20 text-blue-400 rounded-lg text-sm hover:bg-blue-500/30"
            >
              0.5x
            </button>
            <button
              onClick={() => sceneControls.setSpeed(1)}
              className="px-3 py-1.5 bg-blue-500/20 text-blue-400 rounded-lg text-sm hover:bg-blue-500/30"
            >
              1x
            </button>
            <button
              onClick={() => sceneControls.setSpeed(2)}
              className="px-3 py-1.5 bg-blue-500/20 text-blue-400 rounded-lg text-sm hover:bg-blue-500/30"
            >
              2x
            </button>
          </div>
        </div>
        
        {/* 帧信息 */}
        {lastFrame && (
          <div className="mt-4 pt-4 border-t border-white/10">
            <h4 className="text-gray-400 text-sm mb-2">最新帧信息</h4>
            <div className="text-xs text-gray-500 font-mono">
              <div>时间戳: {new Date(lastFrame.timestamp).toLocaleTimeString()}</div>
              <div>对象数: {lastFrame.data.objects?.length || 0}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// 使用示例：
// <WebSocketSceneExample 
//   webSocketUrl="ws://localhost:8080/scene/stream" 
//   sceneId="industrial-scene-01" 
// />
