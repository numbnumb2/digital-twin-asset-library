'use client'

import { useState } from 'react'
import { Asset } from '@/context/AssetContext'
import dynamic from 'next/dynamic'

// 动态导入 3D 预览组件，减少初始包体积
const Scene = dynamic(() => import('./ThreeScene').then(mod => mod.Scene), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-slate-900/50">
      <div className="w-6 h-6 border-2 border-purple-500/30 border-t-purple-500 rounded-full animate-spin"></div>
    </div>
  )
})

interface AssetCardProps {
  asset: Asset
  onPreviewClick: () => void
}

export function AssetCard({ asset, onPreviewClick }: AssetCardProps) {
  const [isHovered, setIsHovered] = useState(false)

  // 检查是否为 3D 模型文件
  const is3DModel = (url?: string) => {
    if (!url) return false
    const ext = url.split('.').pop()?.toLowerCase()
    return ['fbx', 'glb', 'gltf'].includes(ext || '')
  }

  const hasModel = is3DModel(asset.modelUrl)

  return (
    <div 
      className="bg-[#1A1A2E]/40 backdrop-blur-md rounded-2xl border border-white/10 hover:border-purple-500/50 transition-all duration-300 group overflow-hidden"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* 缩略图区域 */}
      <div className="relative aspect-video overflow-hidden bg-slate-900/50">
        {/* 默认静态内容 */}
        <div className={`w-full h-full flex items-center justify-center transition-opacity duration-300 ${isHovered && hasModel ? 'opacity-0' : 'opacity-100'}`}>
          {asset.thumbnail ? (
            <span className="text-4xl filter drop-shadow-lg">{asset.thumbnail}</span>
          ) : (
            <div className="text-gray-500 text-xs font-medium uppercase tracking-wider">No Preview</div>
          )}
        </div>

        {/* 悬停时的 3D 预览 - 极致性能优化：仅在 Hover 且是 3D 模型时挂载 */}
        {isHovered && hasModel && (
          <div className="absolute inset-0 z-10 pointer-events-none animate-fade-in">
            <Scene modelUrl={asset.modelUrl} />
          </div>
        )}

        {/* 预览按钮遮罩 */}
        <div className="absolute inset-0 z-20 bg-gradient-to-t from-[#0D0D0F] via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center">
          <button
            onClick={(e) => {
              e.stopPropagation();
              onPreviewClick();
            }}
            className="px-5 py-2 bg-gradient-to-r from-purple-600 to-pink-600 text-white text-sm font-medium rounded-full shadow-lg shadow-purple-500/30 transform translate-y-4 group-hover:translate-y-0 transition-all duration-300 hover:scale-105 active:scale-95"
          >
            详情预览
          </button>
        </div>
        
        {/* 类型标签 */}
        <div className="absolute top-3 left-3 z-20">
          <span className="px-2 py-1 bg-black/40 backdrop-blur-md border border-white/10 text-[10px] text-gray-200 rounded-md font-medium uppercase tracking-widest">
            {asset.deviceType?.replace('dt-', '') || 'Unknown'}
          </span>
        </div>
      </div>

      {/* 资产信息 */}
      <div className="p-4 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-gray-100 text-sm truncate flex-1 group-hover:text-purple-400 transition-colors">
            {asset.name}
          </h3>
          <span className="text-[10px] text-gray-500 font-mono">
            {new Date(asset.createdAt).toLocaleDateString()}
          </span>
        </div>
        <p className="text-xs text-gray-400 line-clamp-2 leading-relaxed min-h-[32px]">
          {asset.description || '暂无描述信息'}
        </p>
        
        {/* 底部装饰条 */}
        <div className="pt-2 flex items-center gap-3">
          <div className="flex-1 h-1 bg-white/5 rounded-full overflow-hidden">
            <div className="w-1/3 h-full bg-gradient-to-r from-purple-500 to-pink-500 opacity-50"></div>
          </div>
          <div className="flex gap-1.5">
            <div className="w-1 h-1 rounded-full bg-purple-500/40"></div>
            <div className="w-1 h-1 rounded-full bg-pink-500/40"></div>
          </div>
        </div>
      </div>
    </div>
  )
}
