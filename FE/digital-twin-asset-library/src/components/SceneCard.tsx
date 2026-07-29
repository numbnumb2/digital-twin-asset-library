'use client'

import { useState } from 'react'
import { IndustrialScene } from '@/data/mockScenes'
import { useScene } from '@/context/SceneContext'

// 状态配置
const statusConfig = {
  running: { 
    label: '运行中', 
    bgClass: 'bg-green-500/20', 
    textClass: 'text-green-400', 
    borderClass: 'border-green-500/30',
    dotClass: 'bg-green-400'
  },
  idle: { 
    label: '空闲', 
    bgClass: 'bg-blue-500/20', 
    textClass: 'text-blue-400', 
    borderClass: 'border-blue-500/30',
    dotClass: 'bg-blue-400'
  },
  maintenance: { 
    label: '维护中', 
    bgClass: 'bg-yellow-500/20', 
    textClass: 'text-yellow-400', 
    borderClass: 'border-yellow-500/30',
    dotClass: 'bg-yellow-400'
  },
  offline: { 
    label: '离线', 
    bgClass: 'bg-red-500/20', 
    textClass: 'text-red-400', 
    borderClass: 'border-red-500/30',
    dotClass: 'bg-red-400'
  }
}

interface SceneCardProps {
  scene: IndustrialScene
  viewMode: 'grid' | 'list'
  onToggleFavorite?: (sceneId: string) => void
}

export function SceneCard({ scene, viewMode, onToggleFavorite }: SceneCardProps) {
  const { setCurrentScene, navigateToScene } = useScene()
  const [isHovered, setIsHovered] = useState(false)

  const status = statusConfig[scene.status]

  const handleEnterScene = (e: React.MouseEvent) => {
    e.stopPropagation()
    setCurrentScene(scene)
    navigateToScene(scene.id, 'scene-runner')
  }

  const handleToggleFavorite = (e: React.MouseEvent) => {
    e.stopPropagation()
    onToggleFavorite?.(scene.id)
  }

  // 状态徽章组件（带脉动效果）
  const StatusBadge = ({ showPulse = true }: { showPulse?: boolean }) => (
    <span className={`
      inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border backdrop-blur-sm
      ${status.bgClass} ${status.textClass} ${status.borderClass}
      ${scene.status === 'running' && showPulse ? 'relative' : ''}
    `}>
      <span className={`w-1.5 h-1.5 rounded-full ${status.dotClass}`} />
      {status.label}
      {/* 运行中状态的脉动光晕 */}
      {scene.status === 'running' && showPulse && (
        <span className="absolute inset-0 rounded-full animate-ping opacity-20 bg-green-400" />
      )}
    </span>
  )

  if (viewMode === 'list') {
    return (
      <div 
        className="group bg-[#252530]/80 backdrop-blur-sm border border-white/10 rounded-xl overflow-hidden transition-all duration-300 hover:border-[#A855F7]/50 hover:shadow-lg hover:shadow-purple-500/10 cursor-pointer flex items-center p-4 gap-4"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
      >
        {/* 缩略图 */}
        <div className="relative w-16 h-16 bg-gradient-to-br from-[#1A1A2E] to-[#252530] rounded-lg flex items-center justify-center shrink-0">
          <span className="text-4xl">{scene.thumbnail}</span>
          {/* 状态徽章 */}
          <div className="absolute -top-2 -right-2">
            <StatusBadge showPulse={false} />
          </div>
        </div>

        {/* 信息 */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <h3 className="text-lg font-semibold text-white group-hover:text-[#C084FC] transition-colors truncate">
              {scene.name}
            </h3>
            {/* 收藏图标 */}
            <button
              onClick={handleToggleFavorite}
              className={`shrink-0 transition-all ${scene.isFavorite ? 'text-[#EC4899]' : 'text-gray-500 hover:text-[#EC4899]'}`}
              aria-label={scene.isFavorite ? '取消收藏' : '添加收藏'}
            >
              <svg className="w-4 h-4" fill={scene.isFavorite ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
              </svg>
            </button>
          </div>
          <p className="text-gray-400 text-sm mb-2 line-clamp-1">{scene.description}</p>
          <div className="flex items-center gap-3 text-sm text-gray-500">
            <span className="flex items-center gap-1">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              {scene.assetCount} 个设备
            </span>
            <span className="flex items-center gap-1">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              {scene.lastUpdate}
            </span>
            <span className="flex items-center gap-1">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              {scene.author}
            </span>
          </div>
        </div>

        {/* 标签 */}
        <div className="flex items-center gap-2 shrink-0">
          {scene.tags.slice(0, 2).map(tag => (
            <span key={tag} className="px-2 py-1 bg-white/5 border border-white/10 rounded-full text-xs text-gray-400">
              {tag}
            </span>
          ))}
        </div>

        {/* 操作按钮 */}
        <div className="flex items-center gap-2 shrink-0">
          <button 
            onClick={handleEnterScene}
            className="px-4 py-2 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-lg text-sm hover:from-[#7C3AED] hover:to-[#DB2777] transition-all shadow-lg active:scale-95"
            aria-label="进入场景"
          >
            进入场景
          </button>
        </div>
      </div>
    )
  }

  // 网格视图
  return (
    <div 
      className="group bg-[#252530]/80 backdrop-blur-sm border border-white/10 rounded-2xl overflow-hidden transition-all duration-300 hover:border-[#A855F7]/50 hover:shadow-lg hover:shadow-purple-500/10 hover:-translate-y-1 cursor-pointer"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* 缩略图区域 */}
      <div className={`relative h-36 bg-gradient-to-br ${scene.gradient} flex items-center justify-center overflow-hidden`}>
        {/* 背景光效 */}
        <div className="absolute inset-0 bg-gradient-to-br from-[#A855F7]/10 to-[#EC4899]/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
        
        {/* Emoji图标 */}
        <span className="text-6xl transition-transform duration-300 group-hover:scale-110 drop-shadow-lg">
          {scene.thumbnail}
        </span>

        {/* 状态徽章（带脉动） */}
        <div className="absolute top-3 right-3">
          <StatusBadge />
        </div>

        {/* 收藏按钮 */}
        <button
          onClick={handleToggleFavorite}
          className={`
            absolute top-3 left-3 p-2 backdrop-blur-sm rounded-lg transition-all
            ${scene.isFavorite 
              ? 'bg-[#EC4899]/20 text-[#EC4899] opacity-100' 
              : 'bg-black/20 text-white opacity-0 group-hover:opacity-100 hover:bg-black/40'
            }
          `}
          aria-label={scene.isFavorite ? '取消收藏' : '添加收藏'}
        >
          <svg className="w-4 h-4" fill={scene.isFavorite ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
          </svg>
        </button>

        {/* Hover Overlay */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D0F] via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-end p-4">
          <button
            onClick={handleEnterScene}
            className="w-full py-2 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-lg text-sm font-medium hover:from-[#7C3AED] hover:to-[#DB2777] transition-all shadow-lg flex items-center justify-center gap-2 active:scale-95"
            aria-label="进入场景"
          >
            <span>进入场景</span>
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
            </svg>
          </button>
        </div>
      </div>

      {/* 内容区域 */}
      <div className="p-4">
        <h3 className="text-lg font-semibold text-white mb-2 group-hover:text-[#C084FC] transition-colors">
          {scene.name}
        </h3>
        <p className="text-gray-400 text-sm mb-4 line-clamp-2">{scene.description}</p>

        {/* 标签 */}
        <div className="flex flex-wrap gap-2 mb-4">
          {scene.tags.map(tag => (
            <span key={tag} className="px-2 py-1 bg-white/5 border border-white/10 rounded-full text-xs text-gray-400">
              {tag}
            </span>
          ))}
        </div>

        {/* 元信息 */}
        <div className="flex items-center justify-between text-sm">
          <div className="flex items-center gap-3 text-gray-400">
            <span className="flex items-center gap-1">
              <svg className="w-4 h-4 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              {scene.assetCount} 个设备
            </span>
            <span className="flex items-center gap-1">
              <svg className="w-4 h-4 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              {scene.lastUpdate}
            </span>
          </div>
          <span className="text-gray-500 flex items-center gap-1">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
            </svg>
            {scene.likes}
          </span>
        </div>
      </div>
    </div>
  )
}
