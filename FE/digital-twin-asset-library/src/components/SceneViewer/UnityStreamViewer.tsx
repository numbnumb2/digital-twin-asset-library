'use client'

import React, { useRef, useState, useCallback, useEffect } from 'react'
import { useWebSocketControls } from './hooks/useWebSocketControls'
import dynamic from 'next/dynamic'

// 动态导入 SceneCanvas 用于本地渲染兜底
const SceneCanvas = dynamic(
  () => import('./SceneCanvas').then(mod => mod.SceneCanvas),
  { 
    ssr: false,
    loading: () => <div className="w-full h-full bg-[#1a1a2e]" />
  }
)

/**
 * UnityStreamViewer - Unity 云渲染像素流送接收组件
 * 
 * 功能：
 * 1. 接收 WebRTC/HLS 视频流展示远程 Unity 场景
 * 2. 捕获用户鼠标/触摸交互并归一化坐标
 * 3. 通过 WebSocket 实时回传交互指令到后端
 */
export function UnityStreamViewer() {
  const containerRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [hasError, setHasError] = useState(false)
  const lastSentTime = useRef(0)
  const THROTTLE_MS = 50 // 50ms 节流，避免高频指令拥塞

  // 接入 WebSocket 指令下发 Hook
  const { isConnected, sendCommand } = useWebSocketControls({
    mockEnabled: false // 在云渲染模式下，我们依赖真实连接发送指令
  })

  // 坐标归一化转换 (NDC)
  const getNormalizedCoordinates = (e: React.PointerEvent | React.WheelEvent) => {
    if (!containerRef.current) return { x: 0, y: 0 }
    const rect = containerRef.current.getBoundingClientRect()
    const x = (e.clientX - rect.left) / rect.width
    const y = (e.clientY - rect.top) / rect.height
    return {
      x: Math.max(0, Math.min(1, x)),
      y: Math.max(0, Math.min(1, y))
    }
  }

  // 发送交互指令
  const sendInputInstruction = useCallback((state: 'start' | 'moving' | 'end', x: number, y: number) => {
    const now = Date.now()
    // 移动过程中进行节流，开始和结束必须发送
    if (state === 'moving' && now - lastSentTime.current < THROTTLE_MS) {
      return
    }

    const instruction = {
      topic: 'unity_input',
      action: 'DRAG_ASSET', // 修改：统一为 DRAG_ASSET
      state,
      normalizedX: parseFloat(x.toFixed(4)),
      normalizedY: parseFloat(y.toFixed(4)),
      timestamp: now
    }

    // 本地开发日志验证
    console.log(`[Unity Interaction] ${state.toUpperCase()}:`, instruction)
    
    // 通过 WebSocket 下发到后端 MAS
    if (isConnected) {
      sendCommand(instruction)
    }
    
    lastSentTime.current = now
  }, [isConnected, sendCommand])

  // 指针事件处理
  const handlePointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    setIsDragging(true)
    const { x, y } = getNormalizedCoordinates(e)
    sendInputInstruction('start', x, y)
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return
    const { x, y } = getNormalizedCoordinates(e)
    sendInputInstruction('moving', x, y)
  }

  const handlePointerUp = (e: React.PointerEvent) => {
    setIsDragging(false)
    const { x, y } = getNormalizedCoordinates(e)
    sendInputInstruction('end', x, y)
  }

  const handlePointerLeave = (e: React.PointerEvent) => {
    if (isDragging) {
      setIsDragging(false)
      const { x, y } = getNormalizedCoordinates(e)
      sendInputInstruction('end', x, y)
    }
  }

  const handleWheel = (e: React.WheelEvent) => {
    const { x, y } = getNormalizedCoordinates(e)
    console.log('[Unity Interaction] ZOOM:', e.deltaY > 0 ? 'OUT' : 'IN', { x, y })
  }

  return (
    <div 
      ref={containerRef}
      className="relative w-full h-full bg-[#0D0D0F] overflow-hidden group select-none"
    >
      {/* 连接状态标识 */}
      <div className="absolute top-4 left-4 z-30 flex items-center gap-2 px-3 py-1.5 bg-black/40 backdrop-blur-md rounded-full border border-white/10">
        <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`} />
        <span className="text-[10px] text-gray-300 font-mono uppercase tracking-wider">
          {isConnected ? 'Stream Connected' : 'Local Rendering (Offline)'}
        </span>
      </div>

      {/* 视频流渲染层 (云渲染模式) */}
      {isConnected && !hasError && (
        <video
          ref={videoRef}
          className="w-full h-full object-cover transition-opacity duration-700 opacity-100"
          autoPlay
          playsInline
          muted
          onError={() => setHasError(true)}
        />
      )}

      {/* 本地 3D 渲染兜底 (当没有流时展示默认资产) */}
      {(!isConnected || hasError) && (
        <div className="absolute inset-0 z-10">
           {/* 使用现有的 SceneCanvas 并通过 MockDataSource 加载默认模型 */}
           <SceneCanvas 
             dataSource={new (require('@/lib/data-sources').MockDataSource)({ sceneId: 'default' })}
             onReady={() => console.log('Local scene ready with default asset')}
           />
        </div>
      )}

      {/* 交互拦截层 (透明层) */}
      <div 
        className="absolute inset-0 z-20 cursor-move touch-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onWheel={handleWheel}
      />

      {/* 底部操作提示 */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none">
        <div className="px-4 py-2 bg-black/60 backdrop-blur-md border border-white/10 rounded-lg flex items-center gap-4">
          <div className="flex items-center gap-2">
            <kbd className="px-1.5 py-0.5 bg-white/10 rounded text-[10px] font-mono text-gray-300">Drag</kbd>
            <span className="text-[10px] text-gray-400">Move Asset</span>
          </div>
          <div className="w-px h-3 bg-white/10" />
          <div className="flex items-center gap-2">
            <kbd className="px-1.5 py-0.5 bg-white/10 rounded text-[10px] font-mono text-gray-300">Wheel</kbd>
            <span className="text-[10px] text-gray-400">Zoom</span>
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * 挂载说明：
 * 
 * 建议将此组件挂载到 src/components/SceneViewer/SceneViewer.tsx 中。
 * 找到负责渲染场景的区域（通常是 SceneCanvas 或类似容器），
 * 可以根据配置（例如 mode === 'cloud'）有条件地替换原有的 Three.js 渲染器。
 * 
 * 示例：
 * {config.useCloudRendering ? <UnityStreamViewer /> : <SceneCanvas />}
 */
