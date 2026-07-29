'use client'

import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useAssets, DeviceType, SceneType } from '@/context/AssetContext'

interface CategoryManagementProps {
  onClose: () => void
}

export function CategoryManagement({ onClose }: CategoryManagementProps) {
  const { deviceTypes, addDeviceType, deleteDeviceType, sceneTypes, addSceneType, deleteSceneType } =
    useAssets()
  const [activeTab, setActiveTab] = useState<'device' | 'scene'>('device')
  const [newCategoryName, setNewCategoryName] = useState('')
  const [newCategoryIcon, setNewCategoryIcon] = useState('')
  const [showIconPicker, setShowIconPicker] = useState(false)
  const iconPickerRef = useRef<HTMLDivElement>(null)

  // 微交互动效状态
  const [lastAddedId, setLastAddedId] = useState<string | null>(null)
  const [deletingIds, setDeletingIds] = useState<Set<string>>(new Set())
  const [selectedIconIndex, setSelectedIconIndex] = useState<number | null>(null)
  const [tabIndicatorStyle, setTabIndicatorStyle] = useState({ left: 0, width: 0, opacity: 0 })
  const tabRefs = useRef<{ [key: string]: HTMLElement | null }>({})

  // 删除确认弹窗状态
  const [deleteConfirm, setDeleteConfirm] = useState<{
    show: boolean
    id: string
    name: string
  } | null>(null)

  // 防止滚动穿透
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])

  // 点击外部关闭图标选择器
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (iconPickerRef.current && !iconPickerRef.current.contains(e.target as Node)) {
        setShowIconPicker(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // 更新Tab滑动高亮条位置
  useEffect(() => {
    const tabKey = activeTab
    const tabElement = tabRefs.current[tabKey]
    if (tabElement) {
      const { offsetLeft, offsetWidth } = tabElement
      setTabIndicatorStyle({
        left: offsetLeft,
        width: offsetWidth,
        opacity: 1
      })
    }
  }, [activeTab])

  const handleAddCategory = () => {
    if (!newCategoryName.trim()) return

    // 生成临时ID用于动画追踪
    const tempId = `new-${Date.now()}`

    if (activeTab === 'device') {
      addDeviceType(newCategoryName, newCategoryIcon || undefined)
    } else {
      addSceneType(newCategoryName, newCategoryIcon || undefined)
    }

    setLastAddedId(tempId)
    // 动画完成后清除标记
    setTimeout(() => setLastAddedId(null), 400)

    setNewCategoryName('')
  }

  const handleDeleteCategory = (id: string, name: string, isDefault: boolean) => {
    if (isDefault) {
      alert('默认分类不能删除！')
      return
    }

    // 显示自定义确认弹窗
    setDeleteConfirm({ show: true, id, name })
  }

  const handleConfirmDelete = () => {
    if (!deleteConfirm) return

    const { id } = deleteConfirm

    // 添加删除动画状态
    setDeletingIds(prev => new Set(prev).add(id))

    // 延迟执行实际删除，等待淡出动画完成
    setTimeout(() => {
      if (activeTab === 'device') {
        deleteDeviceType(id)
      } else {
        deleteSceneType(id)
      }
      setDeletingIds(prev => {
        const newSet = new Set(prev)
        newSet.delete(id)
        return newSet
      })
    }, 300)

    // 关闭弹窗
    setDeleteConfirm(null)
  }

  // 图标列表
  const icons = ['🤖', '📡', '🦾', '🔧', '📦', '🎛️', '📷', '🏭', '🔬', '⚡', '🛡️', '📍', '🎯', '💡', '🔌', '⚙️']

  // 排序逻辑：确保"其它设备"/"其它场景"始终在底部
  const currentCategories = [...(activeTab === 'device' ? deviceTypes : sceneTypes)].sort((a, b) => {
    const aIsOther = a.name.includes('其它')
    const bIsOther = b.name.includes('其它')
    
    if (aIsOther && !bIsOther) return 1
    if (!aIsOther && bIsOther) return -1
    return 0
  })

  return createPortal(
    <div className="fixed inset-0 z-[100] overflow-hidden">
      {/* 背景遮罩 */}
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-xl transition-opacity duration-300"
        onClick={onClose}
      />

      {/* 居中容器 */}
      <div className="relative min-h-full flex items-center justify-center p-6">
        {/* 模态框主体 - 左右分栏布局 (放大版) */}
        <div className="relative w-full max-w-3xl h-[min(85vh,720px)] 
                        flex flex-col overflow-hidden rounded-3xl
                        transform transition-all duration-300 animate-modal-in">
          
          {/* 多层玻璃态背景 */}
          <div className="absolute inset-0 bg-gradient-to-br from-[#1A1A2E]/95 via-[#0D0D0F]/98 to-[#1A1A2E]/95 backdrop-blur-2xl"></div>
          <div className="absolute inset-0 bg-gradient-to-br from-[#A855F7]/5 via-transparent to-[#EC4899]/5"></div>
          
          {/* 内发光边框 */}
          <div className="absolute inset-0 rounded-3xl border border-white/10 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.1)]"></div>
          
          {/* 顶部渐变装饰条 */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#8B5CF6] via-[#EC4899] to-[#A855F7]"></div>

          {/* 背景光效 */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <div className="absolute -top-32 -right-32 w-80 h-80 bg-[#A855F7]/15 rounded-full blur-3xl"></div>
            <div className="absolute -bottom-32 -left-32 w-80 h-80 bg-[#EC4899]/15 rounded-full blur-3xl"></div>
          </div>

          {/* ===== 固定头部 ===== */}
          <div className="relative shrink-0 px-8 py-5 border-b border-white/5">
            <button
              onClick={onClose}
              className="absolute top-4 right-4 p-2.5 text-gray-400 hover:text-white hover:bg-white/10 rounded-xl transition-all"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-gradient-to-br from-[#A855F7] to-[#EC4899] rounded-xl flex items-center justify-center shadow-lg shadow-purple-500/30">
                <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                </svg>
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">分类管理</h2>
                <p className="text-gray-500 text-sm mt-0.5">管理设备类型和工业场景分类</p>
              </div>
            </div>

            {/* Tabs */}
            <div className="relative flex mt-5 bg-[#0D0D0F]/60 border border-white/5 rounded-xl p-1.5 overflow-hidden">
              <button
                ref={(el) => { tabRefs.current['device'] = el }}
                onClick={() => setActiveTab('device')}
                className={`flex-1 py-2.5 px-4 rounded-lg transition-all duration-200 text-base font-medium ${
                  activeTab === 'device'
                    ? 'text-white'
                    : 'text-gray-500 hover:text-gray-300'
                }`}
              >
                设备类型
              </button>
              <button
                ref={(el) => { tabRefs.current['scene'] = el }}
                onClick={() => setActiveTab('scene')}
                className={`flex-1 py-2.5 px-4 rounded-lg transition-all duration-200 text-base font-medium ${
                  activeTab === 'scene'
                    ? 'text-white'
                    : 'text-gray-500 hover:text-gray-300'
                }`}
              >
                工业场景
              </button>
              {/* 滑动高亮条 */}
              <div
                className="absolute bottom-0 h-full bg-gradient-to-r from-[#8B5CF6]/20 to-[#EC4899]/20 rounded-lg border border-[#A855F7]/30 transition-all duration-300 ease-out"
                style={{
                  left: `${tabIndicatorStyle.left}px`,
                  width: `${tabIndicatorStyle.width}px`,
                  opacity: tabIndicatorStyle.opacity
                }}
              />
            </div>
          </div>

          {/* ===== 左右分栏主体 ===== */}
          <div className="relative flex-1 flex overflow-hidden">
            
            {/* 左侧：添加区域 */}
            <div className="relative w-64 shrink-0 border-r border-white/5 p-6 flex flex-col">
              <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wide mb-5 flex items-center gap-2">
                <svg className="w-4 h-4 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                </svg>
                添加新分类
              </h3>

              <div className="space-y-4">
                {/* 名称输入 */}
                <div>
                  <label className="block text-xs text-gray-500 mb-1.5 uppercase tracking-wide">名称</label>
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={e => setNewCategoryName(e.target.value)}
                    placeholder="输入分类名称"
                    className="w-full px-4 py-3 bg-[#0D0D0F]/80 border border-white/10 rounded-xl text-white placeholder-gray-600 focus:outline-none focus:border-[#A855F7]/50 focus:ring-1 focus:ring-[#A855F7]/30 transition-all text-base"
                  />
                </div>

                {/* 图标选择器 */}
                <div className="relative" ref={iconPickerRef}>
                  <label className="block text-xs text-gray-500 mb-1.5 uppercase tracking-wide">图标</label>
                  <button
                    type="button"
                    onClick={() => setShowIconPicker(!showIconPicker)}
                    className="w-full px-4 py-3 bg-[#0D0D0F]/80 border border-white/10 rounded-xl text-white flex items-center justify-between hover:border-[#A855F7]/30 transition-all text-base"
                  >
                    <span className="flex items-center gap-3">
                      <span className="text-xl">{newCategoryIcon || '🎯'}</span>
                      <span className="text-gray-400 text-sm">{newCategoryIcon ? '已选择' : '选择图标'}</span>
                    </span>
                    <svg className={`w-5 h-5 text-gray-500 transition-transform ${showIconPicker ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>

                  {/* 图标下拉面板 */}
                  {showIconPicker && (
                    <div className="absolute top-full left-0 right-0 mt-2 p-3 bg-[#1A1A2E]/98 border border-white/10 rounded-2xl shadow-2xl z-50 backdrop-blur-xl">
                      <div className="grid grid-cols-4 gap-2">
                        {icons.map((icon, index) => (
                          <button
                            key={index}
                            type="button"
                            onClick={() => {
                              setSelectedIconIndex(index)
                              setNewCategoryIcon(icon)
                              setShowIconPicker(false)
                              // 弹跳动画后清除状态
                              setTimeout(() => setSelectedIconIndex(null), 500)
                            }}
                            className={`w-full aspect-square rounded-xl text-xl flex items-center justify-center transition-all duration-200 ${
                              newCategoryIcon === icon
                                ? 'bg-gradient-to-br from-[#A855F7] to-[#EC4899] shadow-lg shadow-purple-500/30'
                                : 'bg-white/5 border border-white/5 hover:bg-white/10 hover:border-[#A855F7]/30'
                            } ${selectedIconIndex === index ? 'animate-bounce' : ''}`}
                          >
                            {icon}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* 添加按钮 */}
                <button
                  onClick={handleAddCategory}
                  disabled={!newCategoryName.trim()}
                  className="w-full mt-3 px-5 py-3.5 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-xl hover:from-[#7C3AED] hover:to-[#DB2777] transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed text-base font-medium shadow-lg shadow-purple-500/20 flex items-center justify-center gap-2"
                >
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                  </svg>
                  添加分类
                </button>
              </div>

              {/* 底部提示 */}
              <div className="mt-auto pt-5">
                <p className="text-xs text-gray-600 leading-relaxed">
                  点击分类列表中的图标可快速编辑
                </p>
              </div>
            </div>

            {/* 右侧：分类列表 */}
            <div className="relative flex-1 flex flex-col overflow-hidden">
              <div className="shrink-0 px-6 py-4 border-b border-white/5 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wide flex items-center gap-2">
                  <svg className="w-4 h-4 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                  </svg>
                  现有分类
                </h3>
                <span className="text-xs text-gray-600 bg-white/5 px-2.5 py-1 rounded-full">
                  {currentCategories.length} 个
                </span>
              </div>

              {/* 分类列表 - 可滚动 */}
              <div className="flex-1 overflow-y-auto px-5 py-4
                              [&::-webkit-scrollbar]:w-2
                              [&::-webkit-scrollbar-track]:bg-transparent
                              [&::-webkit-scrollbar-thumb]:bg-white/10
                              [&::-webkit-scrollbar-thumb]:rounded-full
                              [&::-webkit-scrollbar-thumb]:hover:bg-white/20">
                <div className="space-y-2">
                  {currentCategories.map((category: DeviceType | SceneType, index) => (
                    <div
                      key={category.id}
                      className={`group flex items-center justify-between px-4 py-3.5 rounded-xl
                                 bg-white/[0.02] border border-white/5 
                                 hover:bg-white/[0.05] hover:border-[#A855F7]/30 
                                 transition-all duration-200
                                 ${deletingIds.has(category.id) ? 'animate-fade-out opacity-0 scale-95' : ''}
                                 ${index === currentCategories.length - 1 && lastAddedId ? 'animate-slide-in' : ''}`}
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="w-10 h-10 bg-gradient-to-br from-[#A855F7]/15 to-[#EC4899]/15 rounded-xl flex items-center justify-center border border-white/5 shrink-0 group-hover:border-[#A855F7]/30 transition-colors">
                          <span className="text-xl">{category.icon}</span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-base text-gray-200 group-hover:text-white transition-colors truncate">{category.name}</p>
                          {category.isDefault && (
                            <span className="inline-block mt-1 px-2 py-0.5 bg-[#A855F7]/15 text-[#C084FC] text-xs rounded border border-[#A855F7]/20">
                              默认
                            </span>
                          )}
                        </div>
                      </div>

                      {!category.isDefault && (
                        <button
                          onClick={() => handleDeleteCategory(category.id, category.name, category.isDefault)}
                          className="p-2 text-gray-600 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all duration-200 opacity-0 group-hover:opacity-100 shrink-0"
                        >
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                          </svg>
                        </button>
                      )}
                    </div>
                  ))}
                  
                  {currentCategories.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-16 text-gray-600">
                      <svg className="w-16 h-16 mb-4 opacity-30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                      </svg>
                      <p className="text-base">暂无分类</p>
                      <p className="text-sm mt-1 text-gray-700">在左侧添加第一个分类</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 自定义删除确认弹窗 */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-6 animate-fade-in">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDeleteConfirm(null)} />
          <div className="relative bg-[#1A1A2E]/98 border border-white/10 rounded-2xl p-6 max-w-sm w-full shadow-2xl animate-modal-in">
            <div className="flex items-center gap-4 mb-5">
              <div className="w-12 h-12 bg-red-500/20 rounded-xl flex items-center justify-center shrink-0">
                <svg className="w-6 h-6 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-semibold text-white">确认删除</h3>
                <p className="text-sm text-gray-400 mt-0.5">
                  确定要删除 "<span className="text-red-400">{deleteConfirm.name}</span>" 吗？
                </p>
              </div>
            </div>
            <p className="text-sm text-gray-500 mb-6 leading-relaxed">
              此操作无法撤销。删除后，该分类下的所有关联项将受到影响。
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteConfirm(null)}
                className="flex-1 px-4 py-2.5 bg-white/5 border border-white/10 text-white rounded-xl hover:bg-white/10 transition-all text-sm font-medium"
              >
                取消
              </button>
              <button
                onClick={handleConfirmDelete}
                className="flex-1 px-4 py-2.5 bg-gradient-to-r from-red-500 to-red-600 text-white rounded-xl hover:from-red-600 hover:to-red-700 transition-all text-sm font-medium shadow-lg shadow-red-500/20"
              >
                确认删除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  )
}
