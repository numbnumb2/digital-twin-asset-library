'use client'

import { useState, useCallback } from 'react'
import { IndustrialScene } from '@/data/mockScenes'
import { AssetPicker } from './AssetPicker'
import { MonitoringPanel } from './MonitoringPanel'
import { useScene } from '@/context/SceneContext'

interface SceneDetailPanelProps {
  scene: IndustrialScene & {
    status: string
    assetCount: number
    lastUpdate: string
  }
  onClose: () => void
  onUpdate?: (scene: Partial<IndustrialScene>) => void
}

export function SceneDetailPanel({ scene, onClose, onUpdate }: SceneDetailPanelProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [showAssetPicker, setShowAssetPicker] = useState(false)
  const [showMonitoringPanel, setShowMonitoringPanel] = useState(false)
  const [selectedAssets, setSelectedAssets] = useState<string[]>([])
  const { updateScene } = useScene()

  // 编辑表单状态
  const [formData, setFormData] = useState({
    name: scene.name,
    description: scene.description,
    status: scene.status,
    tags: [...scene.tags],
    author: scene.author,
    authorAvatar: scene.authorAvatar,
    visibility: 'private' as 'private' | 'public' | 'team',
    accessMembers: 3,
  })

  const statusConfig = {
    running: { label: '运行中', bgClass: 'bg-green-500/20', textClass: 'text-green-400', borderClass: 'border-green-500/30' },
    idle: { label: '空闲', bgClass: 'bg-blue-500/20', textClass: 'text-blue-400', borderClass: 'border-blue-500/30' },
    maintenance: { label: '维护中', bgClass: 'bg-yellow-500/20', textClass: 'text-yellow-400', borderClass: 'border-yellow-500/30' },
    offline: { label: '离线', bgClass: 'bg-red-500/20', textClass: 'text-red-400', borderClass: 'border-red-500/30' }
  }

  const status = statusConfig[formData.status as keyof typeof statusConfig] || statusConfig.idle

  // 处理保存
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
    setIsEditing(false)
  }, [formData, scene.id, updateScene, onUpdate])

  // 处理标签输入
  const handleTagInput = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && e.currentTarget.value.trim()) {
      e.preventDefault()
      const newTag = e.currentTarget.value.trim()
      if (!formData.tags.includes(newTag)) {
        setFormData(prev => ({ ...prev, tags: [...prev.tags, newTag] }))
      }
      e.currentTarget.value = ''
    }
  }

  // 移除标签
  const removeTag = (tagToRemove: string) => {
    setFormData(prev => ({
      ...prev,
      tags: prev.tags.filter(tag => tag !== tagToRemove)
    }))
  }

  // 处理资产确认
  const handleAssetConfirm = (assets: string[]) => {
    setSelectedAssets(assets)
    setShowAssetPicker(false)
  }

  return (
    <>
      {/* 遮罩层 */}
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40"
        onClick={onClose}
      />

      {/* 详情面板 */}
      <div className="fixed right-0 top-0 h-full w-[420px] bg-[#1A1A2E]/95 backdrop-blur-xl border-l border-white/10 shadow-2xl z-50 overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 bg-[#1A1A2E]/95 backdrop-blur-xl border-b border-white/10 p-5 z-10">
          <div className="flex items-center justify-between mb-4">
            <button
              onClick={onClose}
              className="p-2 hover:bg-white/10 rounded-lg transition-colors"
            >
              <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
            <div className="flex items-center gap-2">
              {isEditing && (
                <button
                  onClick={() => {
                    setFormData({
                      name: scene.name,
                      description: scene.description,
                      status: scene.status,
                      tags: [...scene.tags],
                      author: scene.author,
                      authorAvatar: scene.authorAvatar,
                      visibility: 'private',
                      accessMembers: 3,
                    })
                    setIsEditing(false)
                  }}
                  className="px-4 py-1.5 rounded-lg text-sm bg-white/5 border border-white/10 text-gray-300 hover:bg-white/10 transition-all"
                >
                  取消
                </button>
              )}
              <button
                onClick={() => {
                  if (isEditing) {
                    handleSave()
                  } else {
                    setIsEditing(true)
                  }
                }}
                className={`px-4 py-1.5 rounded-lg text-sm transition-all ${
                  isEditing
                    ? 'bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white'
                    : 'bg-white/5 border border-white/10 text-gray-300 hover:bg-white/10'
                }`}
              >
                {isEditing ? '保存' : '编辑'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="w-16 h-16 bg-gradient-to-br from-[#A855F7]/20 to-[#EC4899]/20 rounded-xl flex items-center justify-center">
              <span className="text-2xl">{scene.thumbnail}</span>
            </div>
            <div className="flex-1">
              {isEditing ? (
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-lg font-semibold focus:outline-none focus:border-[#A855F7]/50"
                />
              ) : (
                <h2 className="text-xl font-bold text-white mb-1">{scene.name}</h2>
              )}
              {isEditing ? (
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-gray-300 text-sm mt-2 focus:outline-none focus:border-[#A855F7]/50 resize-none"
                  rows={2}
                />
              ) : (
                <p className="text-gray-400 text-sm">{scene.description}</p>
              )}
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="p-5 space-y-5">
          {/* 基本信息 */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <svg className="w-4 h-4 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                基本信息
              </h3>
            </div>

            <div className="bg-white/5 border border-white/10 rounded-xl p-4 space-y-3">
              {/* 状态 */}
              <div className="flex justify-between items-center">
                <span className="text-gray-400 text-sm">场景状态</span>
                {isEditing ? (
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData(prev => ({ ...prev, status: e.target.value }))}
                    className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-[#A855F7]/50"
                  >
                    <option value="running">运行中</option>
                    <option value="idle">空闲</option>
                    <option value="maintenance">维护中</option>
                    <option value="offline">离线</option>
                  </select>
                ) : (
                  <span className={`px-2.5 py-1 rounded-full text-xs font-medium border ${status.bgClass} ${status.textClass} ${status.borderClass}`}>
                    {status.label}
                  </span>
                )}
              </div>

              {/* 创建时间 */}
              <div className="flex justify-between items-center">
                <span className="text-gray-400 text-sm">创建时间</span>
                <span className="text-white text-sm">{scene.createdAt.toLocaleDateString()}</span>
              </div>

              {/* 最近更新 */}
              <div className="flex justify-between items-center">
                <span className="text-gray-400 text-sm">最近更新</span>
                <span className="text-white text-sm">{scene.lastUpdate}</span>
              </div>

              {/* 作者 */}
              <div className="flex justify-between items-center">
                <span className="text-gray-400 text-sm">作者</span>
                {isEditing ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={formData.authorAvatar}
                      onChange={(e) => setFormData(prev => ({ ...prev, authorAvatar: e.target.value }))}
                      className="w-10 bg-white/5 border border-white/10 rounded px-2 py-1 text-center focus:outline-none focus:border-[#A855F7]/50"
                      placeholder="🧑"
                    />
                    <input
                      type="text"
                      value={formData.author}
                      onChange={(e) => setFormData(prev => ({ ...prev, author: e.target.value }))}
                      className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-[#A855F7]/50"
                    />
                  </div>
                ) : (
                  <span className="text-white text-sm flex items-center gap-2">
                    <span>{scene.authorAvatar}</span>
                    {scene.author}
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* 标签管理 */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <svg className="w-4 h-4 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                </svg>
                标签
              </h3>
            </div>

            <div className="bg-white/5 border border-white/10 rounded-xl p-4">
              <div className="flex flex-wrap gap-2 mb-2">
                {formData.tags.map((tag, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 bg-[#A855F7]/20 text-[#A855F7] rounded-full text-xs flex items-center gap-1"
                  >
                    {tag}
                    {isEditing && (
                      <button
                        onClick={() => removeTag(tag)}
                        className="hover:text-red-400 transition-colors"
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    )}
                  </span>
                ))}
              </div>
              {isEditing && (
                <input
                  type="text"
                  placeholder="输入标签后按 Enter 添加..."
                  onKeyDown={handleTagInput}
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/50"
                />
              )}
            </div>
          </section>

          {/* 关联资产 */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <svg className="w-4 h-4 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                关联资产
              </h3>
              <button 
                onClick={() => setShowAssetPicker(true)}
                className="text-sm text-[#A855F7] hover:text-[#C084FC] transition-colors"
              >
                管理
              </button>
            </div>

            <div className="bg-white/5 border border-white/10 rounded-xl p-4">
              <div className="text-center py-6">
                <div className="text-3xl mb-2">📦</div>
                <p className="text-gray-400 text-sm mb-1">已关联 {selectedAssets.length || scene.assetCount} 个设备</p>
                <p className="text-gray-500 text-xs">点击管理按钮查看详情</p>
              </div>
            </div>
          </section>

          {/* 数据配置 */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <svg className="w-4 h-4 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                </svg>
                数据配置
              </h3>
              <button className="text-sm text-[#A855F7] hover:text-[#C084FC] transition-colors">
                配置
              </button>
            </div>

            <div className="bg-white/5 border border-white/10 rounded-xl p-4 space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-gray-400 text-sm">数据源</span>
                <span className="text-white text-sm">3 个连接</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-400 text-sm">报警规则</span>
                <span className="text-white text-sm">5 条规则</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-400 text-sm">采集周期</span>
                <span className="text-white text-sm">1 秒</span>
              </div>
            </div>
          </section>

          {/* 权限设置 */}
          <section>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <svg className="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
                权限设置
              </h3>
            </div>

            <div className="bg-white/5 border border-white/10 rounded-xl p-4 space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-gray-400 text-sm">可见性</span>
                {isEditing ? (
                  <select
                    value={formData.visibility}
                    onChange={(e) => setFormData(prev => ({ ...prev, visibility: e.target.value as 'private' | 'public' | 'team' }))}
                    className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-[#A855F7]/50"
                  >
                    <option value="private">私有</option>
                    <option value="team">团队</option>
                    <option value="public">公开</option>
                  </select>
                ) : (
                  <span className="text-white text-sm flex items-center gap-2">
                    <svg className="w-4 h-4 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                    {formData.visibility === 'private' ? '私有' : formData.visibility === 'team' ? '团队' : '公开'}
                  </span>
                )}
              </div>
              <div className="flex justify-between items-center">
                <span className="text-gray-400 text-sm">访问成员</span>
                {isEditing ? (
                  <input
                    type="number"
                    value={formData.accessMembers}
                    onChange={(e) => setFormData(prev => ({ ...prev, accessMembers: parseInt(e.target.value) || 0 }))}
                    className="w-20 bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-[#A855F7]/50"
                  />
                ) : (
                  <span className="text-white text-sm">{formData.accessMembers} 人</span>
                )}
              </div>
            </div>
          </section>

          {/* 操作按钮 */}
          <div className="space-y-3 pt-4 border-t border-white/10">
            <button 
              onClick={() => setShowMonitoringPanel(true)}
              className="w-full px-4 py-3 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-xl hover:from-[#7C3AED] hover:to-[#DB2777] transition-all shadow-lg flex items-center justify-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              进入场景
            </button>
            <button 
              onClick={() => setShowMonitoringPanel(true)}
              className="w-full px-4 py-3 bg-white/5 border border-white/10 text-gray-300 rounded-xl hover:bg-white/10 transition-all flex items-center justify-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
              监控面板
            </button>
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

      {/* 监控面板弹窗 */}
      {showMonitoringPanel && (
        <>
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60]"
            onClick={() => setShowMonitoringPanel(false)}
          />
          <div className="fixed inset-4 z-[60] flex items-center justify-center">
            <div className="bg-[#1A1A2E]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl w-full max-w-4xl h-full max-h-[600px] overflow-hidden flex flex-col">
              {/* 弹窗头部 */}
              <div className="flex items-center justify-between p-4 border-b border-white/10">
                <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                  <span className="text-xl">📊</span>
                  {scene.name} - 监控面板
                </h2>
                <button
                  onClick={() => setShowMonitoringPanel(false)}
                  className="p-2 hover:bg-white/10 rounded-lg transition-colors"
                >
                  <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
              
              {/* 监控内容 */}
              <div className="flex-1 overflow-hidden">
                <MonitoringPanel sceneId={scene.id} />
              </div>
            </div>
          </div>
        </>
      )}
    </>
  )
}
