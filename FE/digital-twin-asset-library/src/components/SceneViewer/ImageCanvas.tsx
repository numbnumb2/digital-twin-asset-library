// 图像帧渲染组件 - 用于 WebSocket 实时流

'use client'

import { useRef, useEffect, useCallback } from 'react'
import type { WebSocketDataSource } from '@/lib/data-sources'
import type { SceneFrameData } from '@/lib/data-sources/types'

export interface ImageCanvasProps {
  dataSource: WebSocketDataSource
  onReady?: () => void
  onFPSUpdate?: (fps: number) => void
}

export function ImageCanvas({ dataSource, onReady, onFPSUpdate }: ImageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fpsRef = useRef({ frameCount: 0, lastTime: performance.now() })
  
  // 渲染帧
  const renderFrame = useCallback((frame: SceneFrameData) => {
    const canvas = canvasRef.current
    if (!canvas || !frame.data.image) return
    
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    
    // 创建图像
    const img = new Image()
    img.onload = () => {
      // 调整 canvas 尺寸
      if (canvas.width !== img.width || canvas.height !== img.height) {
        canvas.width = img.width
        canvas.height = img.height
      }
      
      // 绘制图像
      ctx.drawImage(img, 0, 0)
      
      // 绘制叠加信息（可选）
      drawOverlay(ctx, frame)
      
      // FPS 计算
      fpsRef.current.frameCount++
      const now = performance.now()
      if (now - fpsRef.current.lastTime >= 1000) {
        const fps = Math.round(fpsRef.current.frameCount * 1000 / (now - fpsRef.current.lastTime))
        onFPSUpdate?.(fps)
        fpsRef.current.frameCount = 0
        fpsRef.current.lastTime = now
      }
    }
    
    img.src = `data:image/png;base64,${frame.data.image}`
  }, [onFPSUpdate])
  
  // 绘制叠加层
  const drawOverlay = (ctx: CanvasRenderingContext2D, frame: SceneFrameData) => {
    // 绘制时间戳
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
    ctx.fillRect(10, 10, 150, 30)
    ctx.fillStyle = '#fff'
    ctx.font = '12px monospace'
    ctx.fillText(`Time: ${new Date(frame.timestamp).toLocaleTimeString()}`, 20, 30)
    
    // 绘制对象信息（如果有）
    if (frame.data.objects && frame.data.objects.length > 0) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.5)'
      ctx.fillRect(10, 50, 150, 30)
      ctx.fillStyle = '#a855f7'
      ctx.fillText(`Objects: ${frame.data.objects.length}`, 20, 70)
    }
  }
  
  // 订阅帧数据
  useEffect(() => {
    dataSource.onFrameData = renderFrame
    
    // 检查是否有最新帧
    if (dataSource.latestFrame) {
      renderFrame(dataSource.latestFrame)
    }
    
    onReady?.()
    
    return () => {
      dataSource.onFrameData = undefined
    }
  }, [dataSource, renderFrame, onReady])
  
  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full object-contain"
      style={{ 
        imageRendering: 'pixelated',
        backgroundColor: '#1a1a2e'
      }}
    />
  )
}
