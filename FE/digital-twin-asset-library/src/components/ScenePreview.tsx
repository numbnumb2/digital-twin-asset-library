'use client'

import { useState, useEffect, useRef } from 'react'
import { Scene as ThreeScene } from './ThreeScene'

interface ScenePreviewProps {
  modelUrl?: string
  isGenerating?: boolean
  sceneName?: string
  metadata?: {
    vertices?: number
    triangles?: number
    objects?: number
  }
  onResetView?: () => void
}

export function ScenePreview({ 
  modelUrl, 
  isGenerating = false, 
  sceneName = '场景预览',
  metadata,
  onResetView 
}: ScenePreviewProps) {
  const [isFullscreen, setIsFullscreen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement)
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange)
  }, [])

  const toggleFullscreen = () => {
    if (!containerRef.current) return
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen()
    } else {
      document.exitFullscreen()
    }
  }

  return (
    <div 
      ref={containerRef}
      className="h-full flex flex-col bg-[#252530] border-l border-white/10"
    >
      {/* Header */}
      <div className="p-4 border-b border-white/10 flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-white flex items-center gap-2">
            <span className="text-xl">🎬</span>
            {sceneName}
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">实时场景预览</p>
        </div>
        <div className="flex items-center gap-2">
          {onResetView && (
            <button
              onClick={onResetView}
              className="p-2 rounded-lg bg-white/5 hover:bg-[#A855F7]/20 text-gray-400 hover:text-[#A855F7] transition-all duration-200"
              title="重置视角"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </button>
          )}
          <button
            onClick={toggleFullscreen}
            className="p-2 rounded-lg bg-white/5 hover:bg-[#A855F7]/20 text-gray-400 hover:text-[#A855F7] transition-all duration-200"
            title={isFullscreen ? '退出全屏' : '全屏查看'}
          >
            {isFullscreen ? (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            ) : (
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
              </svg>
            )}
          </button>
        </div>
      </div>

      {/* 3D Viewer */}
      <div className="flex-1 relative bg-gradient-to-br from-[#0D0D0F] via-[#1A1A2E] to-[#0D0D0F] min-h-0">
        {isGenerating ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center z-10 bg-[#0D0D0F]/80 backdrop-blur-sm">
            <div className="relative">
              <div className="w-20 h-20 border-4 border-[#A855F7]/30 rounded-full animate-spin border-t-[#A855F7]" />
              <div className="absolute inset-0 flex items-center justify-center">
                <svg className="w-8 h-8 text-[#A855F7] animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                </svg>
              </div>
            </div>
            <p className="text-[#A855F7] font-medium mt-4 animate-pulse">正在生成场景...</p>
            <p className="text-gray-500 text-sm mt-1">AI正在为您创建3D场景</p>
          </div>
        ) : (
          <div className="absolute inset-0">
            <ThreeScene modelUrl={modelUrl} />
          </div>
        )}

        {/* Controls Overlay */}
        {!isGenerating && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 bg-[#1A1A2E]/90 backdrop-blur-sm px-4 py-2 rounded-xl text-xs text-gray-400 border border-white/10 pointer-events-none">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122" />
                </svg>
                拖动旋转
              </span>
              <span className="flex items-center gap-1">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" />
                </svg>
                滚轮缩放
              </span>
              <span className="flex items-center gap-1">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                </svg>
                右键平移
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Metadata Panel */}
      {metadata && (
        <div className="p-3 border-t border-white/10 bg-[#1A1A2E]/30">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-[#252530]/50 rounded-lg p-2 border border-[#A855F7]/20">
              <p className="text-xs text-gray-500">顶点数</p>
              <p className="text-sm font-semibold text-white mt-0.5">
                {metadata.vertices?.toLocaleString() || '-'}
              </p>
            </div>
            <div className="bg-[#252530]/50 rounded-lg p-2 border border-[#EC4899]/20">
              <p className="text-xs text-gray-500">三角形</p>
              <p className="text-sm font-semibold text-white mt-0.5">
                {metadata.triangles?.toLocaleString() || '-'}
              </p>
            </div>
            <div className="bg-[#252530]/50 rounded-lg p-2 border border-[#8B5CF6]/20">
              <p className="text-xs text-gray-500">对象数</p>
              <p className="text-sm font-semibold text-white mt-0.5">
                {metadata.objects || '-'}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
