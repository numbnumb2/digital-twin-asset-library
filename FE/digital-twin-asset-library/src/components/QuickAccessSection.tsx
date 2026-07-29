'use client'

import { IndustrialScene } from '@/data/mockScenes'
import { useScene } from '@/context/SceneContext'

// 状态配置
const statusConfig = {
  running: { label: '运行中', dotClass: 'bg-green-400' },
  idle: { label: '空闲', dotClass: 'bg-blue-400' },
  maintenance: { label: '维护中', dotClass: 'bg-yellow-400' },
  offline: { label: '离线', dotClass: 'bg-red-400' }
}

interface QuickAccessSectionProps {
  scenes: IndustrialScene[]
  onToggleFavorite?: (sceneId: string) => void
}

export function QuickAccessSection({ scenes, onToggleFavorite }: QuickAccessSectionProps) {
  const { setCurrentScene, navigateToScene } = useScene()

  const handleEnterScene = (sceneId: string) => {
    const scene = scenes.find(s => s.id === sceneId)
    if (scene) {
      setCurrentScene(scene)
      navigateToScene(sceneId, 'scene-runner')
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-base font-semibold text-white flex items-center gap-2">
          <svg className="w-5 h-5 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
          快速访问
        </h3>
        <button className="text-sm text-gray-400 hover:text-white transition-colors flex items-center gap-1">
          查看全部
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </div>

      {/* 快速访问卡片 */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {scenes.map((scene) => {
          const status = statusConfig[scene.status]
          
          return (
            <div
              key={scene.id}
              className="group bg-[#252530]/60 backdrop-blur-sm border border-white/10 rounded-xl p-4 transition-all duration-300 hover:border-[#A855F7]/50 hover:shadow-lg hover:shadow-purple-500/10 hover:-translate-y-0.5 cursor-pointer"
            >
              <div className="flex items-center gap-3">
                {/* 图标 */}
                <div 
                  className={`w-10 h-10 rounded-lg bg-gradient-to-br ${scene.gradient} flex items-center justify-center shrink-0 group-hover:scale-110 transition-transform relative`}
                  onClick={() => handleEnterScene(scene.id)}
                >
                  <span className="text-xl">{scene.thumbnail}</span>
                </div>

                {/* 信息 */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h4 
                      className="text-sm font-semibold text-white truncate group-hover:text-[#C084FC] transition-colors cursor-pointer"
                      onClick={() => handleEnterScene(scene.id)}
                    >
                      {scene.name}
                    </h4>
                    {/* 收藏图标 */}
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        onToggleFavorite?.(scene.id)
                      }}
                      className={`shrink-0 transition-all ${scene.isFavorite ? 'text-[#EC4899]' : 'text-gray-500 hover:text-[#EC4899]'}`}
                      aria-label={scene.isFavorite ? '取消收藏' : '添加收藏'}
                    >
                      <svg className="w-3 h-3" fill={scene.isFavorite ? 'currentColor' : 'none'} stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                      </svg>
                    </button>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-gray-400">
                    <span className={`w-1.5 h-1.5 rounded-full ${status.dotClass}`}></span>
                    <span>{status.label}</span>
                    <span>·</span>
                    <span>{scene.assetCount} 设备</span>
                    <span>·</span>
                    <span>{scene.lastUpdate}</span>
                  </div>
                </div>

                {/* 箭头 */}
                <button
                  onClick={() => handleEnterScene(scene.id)}
                  className="shrink-0 p-1 text-gray-500 group-hover:text-white transition-colors"
                  aria-label="进入场景"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
