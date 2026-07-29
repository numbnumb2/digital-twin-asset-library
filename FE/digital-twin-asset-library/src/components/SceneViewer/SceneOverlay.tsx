// 场景叠加层（状态栏 + 自定义内容）

'use client'

import { DataSourceStatus } from '@/lib/data-sources'
import { SceneControls } from './SceneControls'

interface SceneOverlayProps {
  status: DataSourceStatus
  fps?: number
  isFullscreen: boolean
  isConnected: boolean
  showControls: boolean
  showStatus: boolean
  onToggleFullscreen: () => void
  onRefresh: () => void
  onZoomIn?: () => void
  onZoomOut?: () => void
  onResetView?: () => void
  children?: React.ReactNode
}

const statusConfig = {
  connected: { 
    label: '已连接', 
    color: 'bg-green-500', 
    textColor: 'text-green-400' 
  },
  connecting: { 
    label: '连接中', 
    color: 'bg-yellow-500 animate-pulse', 
    textColor: 'text-yellow-400' 
  },
  disconnected: { 
    label: '已断开', 
    color: 'bg-gray-500', 
    textColor: 'text-gray-400' 
  },
  error: { 
    label: '连接错误', 
    color: 'bg-red-500', 
    textColor: 'text-red-400' 
  }
}

export function SceneOverlay({
  status,
  fps,
  isFullscreen,
  isConnected,
  showControls,
  showStatus,
  onToggleFullscreen,
  onRefresh,
  onZoomIn,
  onZoomOut,
  onResetView,
  children
}: SceneOverlayProps) {
  const statusInfo = statusConfig[status]
  
  return (
    <div className="absolute inset-0 pointer-events-none z-20">
      {/* 顶部状态栏 */}
      {showStatus && (
        <div className="absolute top-0 left-0 right-0 p-3 pointer-events-auto">
          <div className="flex items-center justify-between">
            {/* 左侧状态 */}
            <div className="flex items-center gap-3">
              {/* 连接状态 */}
              <div className="flex items-center gap-2 px-3 py-1.5 bg-black/40 backdrop-blur-sm rounded-full border border-white/10">
                <div className={`w-2 h-2 rounded-full ${statusInfo.color}`} />
                <span className={`text-xs font-medium ${statusInfo.textColor}`}>
                  {statusInfo.label}
                </span>
              </div>
              
              {/* FPS 显示 */}
              {fps !== undefined && (
                <div className="flex items-center gap-2 px-3 py-1.5 bg-black/40 backdrop-blur-sm rounded-full border border-white/10">
                  <svg className="w-3.5 h-3.5 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                  <span className="text-xs font-medium text-white">
                    {fps} FPS
                  </span>
                </div>
              )}
            </div>
            
            {/* 右侧控制 */}
            {showControls && (
              <SceneControls
                isFullscreen={isFullscreen}
                isConnected={isConnected}
                onToggleFullscreen={onToggleFullscreen}
                onRefresh={onRefresh}
                onZoomIn={onZoomIn}
                onZoomOut={onZoomOut}
                onResetView={onResetView}
              />
            )}
          </div>
        </div>
      )}
      
      {/* 自定义叠加内容 */}
      {children && (
        <div className="absolute inset-0 pointer-events-auto">
          {children}
        </div>
      )}
      
      {/* 底部信息（可选） */}
      {showStatus && (
        <div className="absolute bottom-0 left-0 right-0 p-3 pointer-events-auto">
          <div className="flex items-center justify-between">
            {/* 左下角提示 */}
            <div className="px-3 py-1.5 bg-black/40 backdrop-blur-sm rounded-lg border border-white/10">
              <span className="text-xs text-gray-400">
                拖动旋转 • 滚轮缩放 • 右键平移
              </span>
            </div>
            
            {/* 右下角图标 */}
            <div className="flex items-center gap-2 px-3 py-1.5 bg-gradient-to-r from-[#A855F7]/20 to-[#EC4899]/20 backdrop-blur-sm rounded-lg border border-[#A855F7]/30">
              <span className="text-xs text-gray-300">Hyper3D</span>
              <div className="w-4 h-4 rounded bg-gradient-to-br from-[#A855F7] to-[#EC4899]" />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
