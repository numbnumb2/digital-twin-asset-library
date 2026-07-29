'use client'

import { useState, useCallback } from 'react'
import { IndustrialScene } from '@/data/mockScenes'
import { Scene } from './ThreeScene'
import { AssetPicker } from './AssetPicker'
import { useScene } from '@/context/SceneContext'

interface SceneViewPanelProps {
  scene: IndustrialScene
  onClose: () => void
  onUpdate?: (scene: Partial<IndustrialScene>) => void
}

export function SceneViewPanel({ scene, onClose, onUpdate }: SceneViewPanelProps) {
  const [formData, setFormData] = useState({
    name: scene.name,
    description: scene.description,
    status: scene.status,
    tags: [...scene.tags],
    author: scene.author,
    authorAvatar: scene.authorAvatar,
  })
  
  const [showAssetPicker, setShowAssetPicker] = useState(false)
  const [selectedAssets, setSelectedAssets] = useState<string[]>([])
  const [hasChanges, setHasChanges] = useState(false)
  const { updateScene } = useScene()

  const statusConfig = {
    running: { label: '运行中', bgClass: 'bg-green-500/20', textClass: 'text-green-400', borderClass: 'border-green-500/30', dotClass: 'bg-green-400' },
    idle: { label: '空闲', bgClass: 'bg-blue-500/20', textClass: 'text-blue-400', borderClass: 'border-blue-500/30', dotClass: 'bg-blue-400' },
    maintenance: { label: '维护中', bgClass: 'bg-yellow-500/20', textClass: 'text-yellow-400', borderClass: 'border-yellow-500/30', dotClass: 'bg-yellow-400' },
    offline: { label: '离线', bgClass: 'bg-red-500/20', textClass: 'text-red-400', borderClass: 'border-red-500/30', dotClass: 'bg-red-400' }
  }

  const status = statusConfig[formData.status]

  // 检测表单变化
  const handleChange = (field: string, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }))
    setHasChanges(true)
  }

  // 保存修改
  const handleSave = useCallback(() => {
    updateScene(scene.id, {
      name: formData.name,
      description: formData.description,
      status: formData.status as IndustrialScene['status'],
      tags: formData.tags,
      author: formData.author,
      authorAvatar: formData.authorAvatar,
    })
    onUpdate?.({
      name: formData.name,
      description: formData.description,
      status: formData.status as IndustrialScene['status'],
      tags: formData.tags,
    })
    setHasChanges(false)
  }, [formData, scene.id, updateScene, onUpdate])

  // 标签管理
  const handleTagInput = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && e.currentTarget.value.trim()) {
      e.preventDefault()
      const newTag = e.currentTarget.value.trim()
      if (!formData.tags.includes(newTag)) {
        handleChange('tags', [...formData.tags, newTag])
      }
      e.currentTarget.value = ''
    }
  }

  const removeTag = (tagToRemove: string) => {
    handleChange('tags', formData.tags.filter(tag => tag !== tagToRemove))
  }

  // 资产确认
  const handleAssetConfirm = (assets: string[]) => {
    setSelectedAssets(assets)
    setShowAssetPicker(false)
  }

  return (
    <>
      {/* 全屏遮罩 */}
      <div className="fixed inset-0 z-50 bg-[#0D0D0F]/95 backdrop-blur-xl">
        {/* 左右分栏布局 */}
        <div className="flex h-full">
          {/* 左侧：3D 场景展示区（65%） */}
          <div className="w-[65%] h-full relative">
            {/* 场景容器 */}
            <div className="absolute inset-4 bg-gradient-to-br from-[#1A1A2E] to-[#252530] rounded-2xl border border-white/10 overflow-hidden shadow-2xl">
              {/* 紫粉渐变装饰光晕 */}
              <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-[#8B5CF6] via-[#A855F7] to-[#EC4899] opacity-60"></div>
              
              {/* Three.js 场景 */}
              <Scene modelUrl={scene.modelUrl} />
              
              {/* 顶部工具栏 */}
              <div className="absolute top-4 right-4 flex gap-2">
                <button 
                  className="p-2 bg-black/40 backdrop-blur-sm rounded-lg border border-white/10 text-white hover:bg-black/60 transition-all"
                  aria-label="重置视角"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                </button>
                <button 
                  className="p-2 bg-black/40 backdrop-blur-sm rounded-lg border border-white/10 text-white hover:bg-black/60 transition-all"
                  aria-label="全屏"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                  </svg>
                </button>
              </div>
              
              {/* 场景名称悬浮提示 */}
              <div className="absolute bottom-4 left-4 px-4 py-2 bg-black/40 backdrop-blur-sm rounded-lg border border-white/10">
                <h3 className="text-white font-semibold">{scene.name}</h3>
                <p className="text-gray-400 text-sm">{scene.description}</p>
              </div>
            </div>
          </div>

          {/* 右侧：信息与编辑面板（35%） */}
          <div className="w-[35%] h-full bg-[#1A1A2E]/80 backdrop-blur-xl border-l border-white/10 flex flex-col">
            {/* 顶部标题 */}
            <div className="p-6 border-b border-white/10">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-bold bg-gradient-to-r from-white via-[#A855F7] to-[#EC4899] bg-clip-text text-transparent">
                  场景详情
                </h2>
                {hasChanges && (
                  <span className="px-2 py-1 bg-yellow-500/20 text-yellow-400 text-xs rounded-full border border-yellow-500/30">
                    未保存
                  </span>
                )}
              </div>
              
              {/* 场景名称输入 */}
              <div className="mb-4">
                <label className="block text-sm text-gray-400 mb-2">场景名称</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                  className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white text-lg font-semibold focus:outline-none focus:border-[#A855F7]/50 transition-all"
                  placeholder="输入场景名称"
                />
              </div>

              {/* 状态徽章 */}
              <div className="flex items-center gap-2">
                <span className={`px-3 py-1 rounded-full text-sm font-medium border ${status.bgClass} ${status.textClass} ${status.borderClass} relative`}>
                  <span className={`w-2 h-2 rounded-full ${status.dotClass} inline-block mr-1.5`} />
                  {status.label}
                  {scene.status === 'running' && (
                    <span className="absolute inset-0 rounded-full animate-ping opacity-20 bg-green-400" />
                  )}
                </span>
                <span className="text-gray-400 text-sm">•</span>
                <span className="text-gray-400 text-sm">{scene.lastUpdate}</span>
              </div>
            </div>

            {/* 可滚动内容区 */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* 基本信息 */}
              <section>
                <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-4">
                  <svg className="w-4 h-4 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                  基本信息
                </h3>

                <div className="space-y-4">
                  {/* 描述 */}
                  <div>
                    <label className="block text-sm text-gray-400 mb-2">场景描述</label>
                    <textarea
                      value={formData.description}
                      onChange={(e) => handleChange('description', e.target.value)}
                      className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-gray-300 text-sm focus:outline-none focus:border-[#A855F7]/50 transition-all resize-none"
                      rows={3}
                      placeholder="描述场景的用途和特点..."
                    />
                  </div>

                  {/* 状态选择 */}
                  <div>
                    <label className="block text-sm text-gray-400 mb-2">运行状态</label>
                    <select
                      value={formData.status}
                      onChange={(e) => handleChange('status', e.target.value)}
                      className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:border-[#A855F7]/50 transition-all"
                    >
                      <option value="running">运行中</option>
                      <option value="idle">空闲</option>
                      <option value="maintenance">维护中</option>
                      <option value="offline">离线</option>
                    </select>
                  </div>

                  {/* 创建时间和作者 */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm text-gray-400 mb-2">创建时间</label>
                      <div className="px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-gray-300 text-sm">
                        {scene.createdAt.toLocaleDateString()}
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm text-gray-400 mb-2">作者</label>
                      <div className="px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-gray-300 text-sm flex items-center gap-2">
                        <span>{scene.authorAvatar}</span>
                        <span>{scene.author}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* 标签管理 */}
              <section>
                <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-4">
                  <svg className="w-4 h-4 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                  </svg>
                  标签管理
                </h3>

                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {formData.tags.map((tag, idx) => (
                      <span
                        key={idx}
                        className="px-3 py-1.5 bg-[#A855F7]/20 text-[#A855F7] rounded-full text-sm flex items-center gap-1.5 border border-[#A855F7]/30"
                      >
                        {tag}
                        <button
                          onClick={() => removeTag(tag)}
                          className="hover:text-red-400 transition-colors"
                          aria-label="移除标签"
                        >
                          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </span>
                    ))}
                  </div>
                  <input
                    type="text"
                    placeholder="输入标签后按 Enter 添加..."
                    onKeyDown={handleTagInput}
                    className="w-full px-4 py-2.5 bg-white/5 border border-white/10 rounded-xl text-white text-sm placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/50 transition-all"
                  />
                </div>
              </section>

              {/* 关联资产 */}
              <section>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <svg className="w-4 h-4 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    关联资产
                  </h3>
                  <button 
                    onClick={() => setShowAssetPicker(true)}
                    className="text-sm text-[#A855F7] hover:text-[#C084FC] transition-colors flex items-center gap-1"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    添加资产
                  </button>
                </div>

                <div className="bg-white/5 border border-white/10 rounded-xl p-4">
                  {selectedAssets.length > 0 ? (
                    <div className="space-y-2">
                      {selectedAssets.map((assetId, idx) => (
                        <div key={idx} className="flex items-center justify-between py-2 px-3 bg-white/5 rounded-lg">
                          <span className="text-white text-sm">资产 {assetId}</span>
                          <button 
                            className="text-red-400 hover:text-red-300 transition-colors"
                            aria-label="移除资产"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-6">
                      <div className="text-4xl mb-2">📦</div>
                      <p className="text-gray-400 text-sm mb-1">已关联 {scene.assetCount} 个资产</p>
                      <p className="text-gray-500 text-xs">点击上方按钮添加资产</p>
                    </div>
                  )}
                </div>
              </section>

              {/* 场景统计 */}
              <section>
                <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-4">
                  <svg className="w-4 h-4 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                  </svg>
                  场景统计
                </h3>

                <div className="grid grid-cols-2 gap-3">
                  <div className="bg-white/5 border border-white/10 rounded-xl p-4">
                    <div className="text-2xl font-bold text-white mb-1">{scene.assetCount}</div>
                    <div className="text-gray-400 text-sm">关联资产</div>
                  </div>
                  <div className="bg-white/5 border border-white/10 rounded-xl p-4">
                    <div className="text-2xl font-bold text-white mb-1">{scene.likes}</div>
                    <div className="text-gray-400 text-sm">收藏数</div>
                  </div>
                </div>
              </section>
            </div>

            {/* 底部操作按钮 */}
            <div className="p-6 border-t border-white/10 space-y-3">
              <button 
                onClick={handleSave}
                disabled={!hasChanges}
                className={`w-full px-4 py-3 rounded-xl font-medium transition-all shadow-lg flex items-center justify-center gap-2 ${
                  hasChanges 
                    ? 'bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white hover:from-[#7C3AED] hover:to-[#DB2777] active:scale-95'
                    : 'bg-white/5 text-gray-500 cursor-not-allowed'
                }`}
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                保存修改
              </button>
              <button 
                onClick={onClose}
                className="w-full px-4 py-3 bg-white/5 border border-white/10 text-gray-300 rounded-xl hover:bg-white/10 transition-all flex items-center justify-center gap-2 active:scale-95"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
                返回列表
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 资产选择器弹窗 */}
      <AssetPicker
        isOpen={showAssetPicker}
        onClose={() => setShowAssetPicker(false)}
        onConfirm={handleAssetConfirm}
        selectedAssets={selectedAssets}
      />
    </>
  )
}
