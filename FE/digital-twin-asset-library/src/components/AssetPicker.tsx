'use client'

import { useState, useMemo } from 'react'

interface Asset {
  id: string
  name: string
  icon: string
  category: string
  description?: string
  tags?: string[]
}

interface AssetPickerProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: (selectedAssets: string[]) => void
  selectedAssets: string[]
}

export function AssetPicker({ isOpen, onClose, onConfirm, selectedAssets: initialSelected }: AssetPickerProps) {
  const [selectedAssets, setSelectedAssets] = useState<string[]>(initialSelected)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('all')

  // 模拟资产数据
  const mockAssets: Asset[] = [
    { id: '1', name: '机器人臂', icon: '🤖', category: '设备', description: '工业机器人臂', tags: ['自动化', '焊接'] },
    { id: '2', name: '智能货架', icon: '📦', category: '仓储', description: '自动化立体货架', tags: ['仓储', '自动化'] },
    { id: '3', name: 'AGV小车', icon: '🚛', category: '运输', description: '自动导航运输车', tags: ['运输', 'AGV'] },
    { id: '4', name: '监控摄像头', icon: '📷', category: '设备', description: '高清监控摄像头', tags: ['监控', '安全'] },
    { id: '5', name: '传送带', icon: '⚙️', category: '设备', description: '自动化传送带', tags: ['传输', '自动化'] },
    { id: '6', name: '控制面板', icon: '🎛️', category: '控制', description: 'PLC控制面板', tags: ['控制', 'PLC'] },
    { id: '7', name: '传感器', icon: '📡', category: '设备', description: '工业传感器', tags: ['传感', '监测'] },
    { id: '8', name: '机械手', icon: '🦾', category: '设备', description: '多轴机械手', tags: ['自动化', '抓取'] },
    { id: '9', name: '叉车', icon: '🚜', category: '运输', description: '智能叉车', tags: ['运输', '搬运'] },
    { id: '10', name: '堆垛机', icon: '🏗️', category: '仓储', description: '自动化堆垛机', tags: ['仓储', '堆垛'] },
    { id: '11', name: '输送线', icon: '➡️', category: '设备', description: '滚筒输送线', tags: ['传输', '物流'] },
    { id: '12', name: '分拣机', icon: '🔀', category: '设备', description: '自动分拣系统', tags: ['分拣', '物流'] },
  ]

  // 获取所有分类
  const categories = useMemo(() => {
    const cats = new Set(mockAssets.map(a => a.category))
    return ['all', ...Array.from(cats)]
  }, [])

  // 筛选资产
  const filteredAssets = useMemo(() => {
    let result = [...mockAssets]

    // 分类筛选
    if (selectedCategory !== 'all') {
      result = result.filter(asset => asset.category === selectedCategory)
    }

    // 搜索筛选
    if (searchQuery) {
      const query = searchQuery.toLowerCase()
      result = result.filter(asset =>
        asset.name.toLowerCase().includes(query) ||
        asset.description?.toLowerCase().includes(query) ||
        asset.tags?.some(tag => tag.toLowerCase().includes(query))
      )
    }

    return result
  }, [selectedCategory, searchQuery])

  const handleToggle = (assetId: string) => {
    setSelectedAssets(prev =>
      prev.includes(assetId)
        ? prev.filter(id => id !== assetId)
        : [...prev, assetId]
    )
  }

  const handleConfirm = () => {
    onConfirm(selectedAssets)
    onClose()
  }

  const handleCancel = () => {
    setSelectedAssets(initialSelected)
    onClose()
  }

  if (!isOpen) return null

  return (
    <>
      {/* 遮罩层 */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50"
        onClick={handleCancel}
      />

      {/* 选择器 */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          className="bg-[#1A1A2E]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="bg-[#1A1A2E]/95 backdrop-blur-xl border-b border-white/10 p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold text-white">选择资产</h2>
              <button
                onClick={handleCancel}
                className="p-2 hover:bg-white/10 rounded-lg transition-colors"
              >
                <svg className="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* 搜索和筛选 */}
            <div className="flex items-center gap-3">
              <div className="relative flex-1">
                <input
                  type="text"
                  placeholder="搜索资产..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full px-4 py-2 pl-10 bg-white/5 border border-white/10 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/50 transition-all"
                />
                <svg className="w-5 h-5 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>

              {/* 分类筛选 */}
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="px-4 py-2 bg-white/5 border border-white/10 rounded-lg text-gray-300 focus:outline-none focus:border-[#A855F7]/50"
              >
                {categories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat === 'all' ? '全部分类' : cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 资产网格 */}
          <div className="p-6 overflow-y-auto" style={{ maxHeight: 'calc(85vh - 180px)' }}>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
              {filteredAssets.map(asset => (
                <button
                  key={asset.id}
                  onClick={() => handleToggle(asset.id)}
                  className={`p-4 rounded-xl border transition-all text-left ${
                    selectedAssets.includes(asset.id)
                      ? 'bg-[#A855F7]/20 border-[#A855F7]/50 text-white'
                      : 'bg-white/5 border-white/10 text-gray-300 hover:border-white/20'
                  }`}
                >
                  {/* 选择指示器 */}
                  <div className="flex items-start justify-between mb-2">
                    <span className="text-4xl">{asset.icon}</span>
                    {selectedAssets.includes(asset.id) && (
                      <div className="w-5 h-5 bg-[#A855F7] rounded-lg flex items-center justify-center">
                        <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                        </svg>
                      </div>
                    )}
                  </div>

                  {/* 资产信息 */}
                  <p className="font-medium mb-1">{asset.name}</p>
                  <p className="text-xs text-gray-500 mb-2">{asset.description}</p>
                  <div className="flex flex-wrap gap-1">
                    {asset.tags?.slice(0, 2).map(tag => (
                      <span key={tag} className="px-2 py-0.5 bg-white/10 rounded-full text-xs text-gray-400">
                        {tag}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>

            {filteredAssets.length === 0 && (
              <div className="text-center py-12">
                <div className="text-6xl mb-4">🔍</div>
                <p className="text-gray-400">没有找到匹配的资产</p>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="bg-[#1A1A2E]/95 backdrop-blur-xl border-t border-white/10 p-6">
            <div className="flex items-center justify-between">
              <div className="text-sm text-gray-400">
                已选择 <span className="text-white font-medium">{selectedAssets.length}</span> 个资产
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={handleCancel}
                  className="px-6 py-2.5 bg-white/5 border border-white/10 rounded-xl text-gray-300 hover:bg-white/10 hover:text-white transition-all"
                >
                  取消
                </button>
                <button
                  onClick={handleConfirm}
                  className="px-6 py-2.5 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-xl hover:from-[#7C3AED] hover:to-[#DB2777] transition-all shadow-lg"
                >
                  确认选择
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
