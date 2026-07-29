'use client'

import { useState, useEffect } from 'react'
import { IndustrialScene } from '@/data/mockScenes'
import { SceneViewer } from './SceneViewer'
import { MonitoringPanel } from './MonitoringPanel'

interface SceneRunnerProps {
  scene: IndustrialScene
  onExit: () => void
}

export function SceneRunner({ scene, onExit }: SceneRunnerProps) {
  const [isMonitoringCollapsed, setIsMonitoringCollapsed] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [showControls, setShowControls] = useState(true)

  // 状态配置
  const statusConfig = {
    running: { label: '运行中', bgClass: 'bg-green-500/20', textClass: 'text-green-400', borderClass: 'border-green-500/30', dotClass: 'bg-green-400' },
    idle: { label: '空闲', bgClass: 'bg-blue-500/20', textClass: 'text-blue-400', borderClass: 'border-blue-500/30', dotClass: 'bg-blue-400' },
    maintenance: { label: '维护中', bgClass: 'bg-yellow-500/20', textClass: 'text-yellow-400', borderClass: 'border-yellow-500/30', dotClass: 'bg-yellow-400' },
    offline: { label: '离线', bgClass: 'bg-red-500/20', textClass: 'text-red-400', borderClass: 'border-red-500/30', dotClass: 'bg-red-400' }
  }

  const status = statusConfig[scene.status as keyof typeof statusConfig] || statusConfig.idle

  // 监听全屏变化
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement)
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  // 监听键盘事件
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onExit()
      }
      if (e.key === 'f' || e.key === 'F') {
        toggleFullscreen()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onExit])

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen()
    } else {
      document.exitFullscreen()
    }
  }

  return (
    <div className="h-screen flex flex-col bg-[#0D0D0F]">
      {/* 顶部导航栏 */}
      <header className="bg-[#1A1A2E]/90 backdrop-blur-xl border-b border-white/10 px-4 py-3 flex items-center justify-between z-20">
        <div className="flex items-center gap-4">
          {/* 返回按钮 */}
          <button
            onClick={onExit}
            className="p-2 hover:bg-white/10 rounded-lg transition-colors"
            title="返回 (Esc)"
          >
            <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
            </svg>
          </button>

          {/* 场景信息 */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-br from-[#A855F7]/20 to-[#EC4899]/20 rounded-lg flex items-center justify-center">
              <span className="text-xl">{scene.thumbnail}</span>
            </div>
            <div>
              <h1 className="text-lg font-semibold text-white">{scene.name}</h1>
              <div className="flex items-center gap-2 mt-0.5">
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${status.bgClass} ${status.textClass} ${status.borderClass}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${status.dotClass} inline-block mr-1`} />
                  {status.label}
                </span>
                <span className="text-xs text-gray-500">{scene.assetCount} 个设备</span>
              </div>
            </div>
          </div>
        </div>

        {/* 右侧控制 */}
        <div className="flex items-center gap-2">
          {/* 显示控制按钮 */}
          <button
            onClick={() => setShowControls(!showControls)}
            className={`p-2 rounded-lg transition-colors ${showControls ? 'bg-[#A855F7]/20 text-[#A855F7]' : 'bg-white/5 text-gray-400 hover:text-white'}`}
            title={showControls ? '隐藏控制' : '显示控制'}
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
          </button>

          {/* 全屏按钮 */}
          <button
            onClick={toggleFullscreen}
            className="p-2 bg-white/5 hover:bg-white/10 rounded-lg transition-colors"
            title={isFullscreen ? '退出全屏 (F)' : '全屏 (F)'}
          >
            {isFullscreen ? (
              <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
              </svg>
            )}
          </button>
        </div>
      </header>

      {/* 主内容区域 */}
      <div className="flex-1 flex overflow-hidden">
        {/* 场景视图 */}
        <div className="flex-1 relative">
          <SceneViewer
            sceneId={scene.id}
            showControls={showControls}
            showStatus={showControls}
            height="100%"
            className="rounded-none border-0"
          />
        </div>

        {/* 监控面板 */}
        <MonitoringPanel
          sceneId={scene.id}
          isCollapsed={isMonitoringCollapsed}
          onToggleCollapse={() => setIsMonitoringCollapsed(!isMonitoringCollapsed)}
        />
      </div>

      {/* 底部状态栏 */}
      <footer className="bg-[#1A1A2E]/90 backdrop-blur-xl border-t border-white/10 px-4 py-2 flex items-center justify-between text-xs text-gray-500">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
            场景运行中
          </span>
          <span>场景 ID: {scene.id}</span>
        </div>
        <div className="flex items-center gap-4">
          <span>创建于 {scene.createdAt.toLocaleDateString()}</span>
          <span>作者: {scene.author}</span>
        </div>
      </footer>
    </div>
  )
}
