'use client'

import { useState } from 'react'
import { mockScenes, IndustrialScene, QuickAction, quickActions } from '@/data/mockScenes'
import { SceneCard } from './SceneCard'
import { QuickActionsPanel } from './QuickActionsPanel'

interface IndustrialSceneGalleryProps {
  onSceneClick?: (scene: IndustrialScene) => void
  onQuickAction?: (action: QuickAction) => void
}

// Tab 类型定义
type SceneTab = 'featured' | 'recent' | 'liked'

export function IndustrialSceneGallery({ onSceneClick, onQuickAction }: IndustrialSceneGalleryProps) {
  const [activeTab, setActiveTab] = useState<SceneTab>('featured')
  const [isLiked, setIsLiked] = useState(false)

  // Tab 配置
  const tabs: { id: SceneTab; label: string }[] = [
    { id: 'featured', label: '精选' },
    { id: 'recent', label: '最新' },
    { id: 'liked', label: '喜欢' }
  ]

  // 处理场景点击
  const handleSceneClick = (scene: IndustrialScene) => {
    onSceneClick?.(scene)
    // 可以在这里添加打开详情预览的逻辑
    console.log('场景详情:', scene)
  }

  // 处理快速操作点击
  const handleQuickAction = (action: QuickAction) => {
    onQuickAction?.(action)
    console.log('快速操作:', action)
  }

  return (
    <div className="w-full h-full flex flex-col">
      {/* 顶部导航 */}
      <div className="flex items-center justify-between mb-4 flex-shrink-0">
        {/* 左侧标题 */}
        <div className="flex items-center gap-3">
          <h2 className="text-white text-lg font-medium">工业场景</h2>
          <span className="text-gray-500 text-xs">{mockScenes.length} 个场景</span>
        </div>

        {/* 右侧操作 */}
        <div className="flex items-center gap-2">
          {/* 搜索按钮 */}
          <button className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 transition-all">
            <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </button>
          
          {/* 筛选按钮 */}
          <button className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/5 text-gray-400 hover:text-white text-xs transition-all">
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
            <span>筛选</span>
          </button>
        </div>
      </div>

      {/* Tab 切换栏 */}
      <div className="flex items-center gap-2 mb-4 flex-shrink-0">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
              activeTab === tab.id
                ? 'bg-white/10 text-white border border-white/20'
                : 'text-gray-400 hover:text-white border border-white/5 hover:border-white/10'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 主内容区域 - 左右分栏 */}
      <div className="flex-1 flex gap-4 min-h-0 overflow-hidden">
        {/* 左侧 - 场景网格 */}
        <div className="flex-1 min-w-0 overflow-y-auto pr-2 custom-scrollbar">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 pb-4">
            {mockScenes.map((scene) => (
              <SceneCard
                key={scene.id}
                scene={scene}
                onClick={handleSceneClick}
              />
            ))}
          </div>
        </div>

        {/* 右侧 - 快速操作面板 */}
        <div className="w-56 flex-shrink-0 border-l border-white/5 pl-4 overflow-y-auto custom-scrollbar">
          <QuickActionsPanel 
            actions={quickActions}
            onActionClick={handleQuickAction}
          />
        </div>
      </div>

      {/* 自定义滚动条样式 */}
      <style jsx global>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(168, 85, 247, 0.3);
          border-radius: 2px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(168, 85, 247, 0.5);
        }
      `}</style>
    </div>
  )
}
