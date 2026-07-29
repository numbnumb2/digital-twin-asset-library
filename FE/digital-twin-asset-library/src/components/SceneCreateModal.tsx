'use client'

import { useState } from 'react'

interface SceneCreateModalProps {
  isOpen: boolean
  onClose: () => void
  mode: 'create' | 'edit'
  sceneData?: {
    id: string
    name: string
    description: string
  }
}

export function SceneCreateModal({ isOpen, onClose, mode, sceneData }: SceneCreateModalProps) {
  const [formData, setFormData] = useState({
    name: sceneData?.name || '',
    description: sceneData?.description || '',
    length: '50',
    width: '30',
    height: '8',
    permission: 'private' as 'public' | 'private' | 'members'
  })
  const [selectedAssets, setSelectedAssets] = useState<string[]>([])
  const [showAssetPicker, setShowAssetPicker] = useState(false)

  if (!isOpen) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    // TODO: 提交表单数据
    console.log('提交数据:', { ...formData, assets: selectedAssets })
    onClose()
  }

  const handleAssetToggle = (assetId: string) => {
    setSelectedAssets(prev =>
      prev.includes(assetId)
        ? prev.filter(id => id !== assetId)
        : [...prev, assetId]
    )
  }

  // 模拟资产数据
  const mockAssets = [
    { id: '1', name: '机器人臂', icon: '🤖', category: '设备' },
    { id: '2', name: '智能货架', icon: '📦', category: '仓储' },
    { id: '3', name: 'AGV小车', icon: '🚛', category: '运输' },
    { id: '4', name: '监控摄像头', icon: '📷', category: '设备' },
    { id: '5', name: '传送带', icon: '⚙️', category: '设备' },
    { id: '6', name: '控制面板', icon: '🎛️', category: '控制' },
  ]

  return (
    <>
      {/* 遮罩层 */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50"
        onClick={onClose}
      />

      {/* 模态框 */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          className="bg-[#1A1A2E]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="sticky top-0 bg-[#1A1A2E]/95 backdrop-blur-xl border-b border-white/10 p-6 z-10">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">
                {mode === 'create' ? '新建场景' : '编辑场景'}
              </h2>
              <button
                onClick={onClose}
                className="p-2 hover:bg-white/10 rounded-lg transition-colors"
              >
                <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-6 space-y-6">
            {/* 基本信息 */}
            <section>
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <svg className="w-4 h-4 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                基本信息
              </h3>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    场景名称 <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="输入场景名称"
                    className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/50 transition-all"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    场景描述
                  </label>
                  <textarea
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="描述场景的用途和特点"
                    rows={3}
                    className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/50 transition-all resize-none"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    场景尺寸 (米)
                  </label>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <input
                        type="number"
                        value={formData.length}
                        onChange={(e) => setFormData({ ...formData, length: e.target.value })}
                        placeholder="长"
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/50 transition-all"
                      />
                      <p className="text-xs text-gray-500 mt-1">长度</p>
                    </div>
                    <div>
                      <input
                        type="number"
                        value={formData.width}
                        onChange={(e) => setFormData({ ...formData, width: e.target.value })}
                        placeholder="宽"
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/50 transition-all"
                      />
                      <p className="text-xs text-gray-500 mt-1">宽度</p>
                    </div>
                    <div>
                      <input
                        type="number"
                        value={formData.height}
                        onChange={(e) => setFormData({ ...formData, height: e.target.value })}
                        placeholder="高"
                        className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/50 transition-all"
                      />
                      <p className="text-xs text-gray-500 mt-1">高度</p>
                    </div>
                  </div>
                </div>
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
                  type="button"
                  onClick={() => setShowAssetPicker(!showAssetPicker)}
                  className="text-sm text-[#A855F7] hover:text-[#C084FC] transition-colors flex items-center gap-1"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                  </svg>
                  添加
                </button>
              </div>

              {/* 已选资产展示 */}
              <div className="grid grid-cols-3 gap-3">
                {mockAssets.filter(asset => selectedAssets.includes(asset.id)).map(asset => (
                  <div
                    key={asset.id}
                    className="bg-white/5 border border-white/10 rounded-xl p-3 group relative"
                  >
                    <div className="text-3xl mb-2">{asset.icon}</div>
                    <p className="text-sm text-white font-medium">{asset.name}</p>
                    <p className="text-xs text-gray-500">{asset.category}</p>
                    <button
                      type="button"
                      onClick={() => handleAssetToggle(asset.id)}
                      className="absolute top-2 right-2 p-1 bg-red-500/20 text-red-400 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </div>
                ))}
              </div>

              {/* 资产选择器（展开时显示） */}
              {showAssetPicker && (
                <div className="mt-4 bg-[#252530]/80 border border-white/10 rounded-xl p-4">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm text-gray-400">选择要关联的资产</span>
                    <button
                      type="button"
                      onClick={() => setShowAssetPicker(false)}
                      className="text-xs text-gray-500 hover:text-white transition-colors"
                    >
                      收起
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    {mockAssets.map(asset => (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => handleAssetToggle(asset.id)}
                        className={`p-3 rounded-xl border transition-all ${
                          selectedAssets.includes(asset.id)
                            ? 'bg-[#A855F7]/20 border-[#A855F7]/50 text-white'
                            : 'bg-white/5 border-white/10 text-gray-300 hover:border-white/20'
                        }`}
                      >
                        <div className="text-3xl mb-2">{asset.icon}</div>
                        <p className="text-sm font-medium">{asset.name}</p>
                        <p className="text-xs text-gray-500">{asset.category}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedAssets.length === 0 && !showAssetPicker && (
                <div className="text-center py-8 bg-white/5 border border-white/10 border-dashed rounded-xl">
                  <div className="text-4xl mb-2">📦</div>
                  <p className="text-gray-400 text-sm">暂无关联资产</p>
                  <button
                    type="button"
                    onClick={() => setShowAssetPicker(true)}
                    className="mt-3 text-sm text-[#A855F7] hover:text-[#C084FC] transition-colors"
                  >
                    点击添加资产
                  </button>
                </div>
              )}
            </section>

            {/* 访问权限 */}
            <section>
              <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
                <svg className="w-4 h-4 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
                访问权限
              </h3>

              <div className="space-y-3">
                {[
                  { value: 'public', label: '公开', desc: '所有用户可见', icon: '🌍' },
                  { value: 'private', label: '私有', desc: '仅自己可见', icon: '🔒' },
                  { value: 'members', label: '指定成员', desc: '仅指定成员可见', icon: '👥' },
                ].map(option => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setFormData({ ...formData, permission: option.value as any })}
                    className={`w-full flex items-center gap-3 p-4 rounded-xl border transition-all ${
                      formData.permission === option.value
                        ? 'bg-[#A855F7]/20 border-[#A855F7]/50 text-white'
                        : 'bg-white/5 border-white/10 text-gray-300 hover:border-white/20'
                    }`}
                  >
                    <span className="text-2xl">{option.icon}</span>
                    <div className="flex-1 text-left">
                      <p className="font-medium">{option.label}</p>
                      <p className="text-sm text-gray-500">{option.desc}</p>
                    </div>
                    <div className={`w-4 h-4 rounded-full border-2 ${
                      formData.permission === option.value
                        ? 'border-[#A855F7] bg-[#A855F7]'
                        : 'border-gray-600'
                    }`}>
                      {formData.permission === option.value && (
                        <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Footer */}
            <div className="flex items-center justify-end gap-3 pt-6 border-t border-white/10">
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 bg-white/5 border border-white/10 rounded-xl text-gray-300 hover:bg-white/10 hover:text-white transition-all"
              >
                取消
              </button>
              <button
                type="submit"
                className="px-6 py-2.5 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-xl hover:from-[#7C3AED] hover:to-[#DB2777] transition-all shadow-lg"
              >
                {mode === 'create' ? '创建场景' : '保存更改'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  )
}
