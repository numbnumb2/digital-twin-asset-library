'use client'

import { useState, useCallback, useMemo } from 'react'
import { SceneDetailPanel } from './SceneDetailPanel'
import { SceneViewPanel } from './SceneViewPanel'
import { ConfirmDialog } from './ConfirmDialog'
import { useToast } from './Toast'
import { QuickAccessSection } from './QuickAccessSection'
import { SceneFilterSidebar } from './SceneFilterSidebar'
import { mockScenes, IndustrialScene } from '@/data/mockScenes'
import { useScene } from '@/context/SceneContext'

type ViewMode = 'grid' | 'list' | 'table'

interface FilterState {
  status: string
  type: string[]
  timeRange: 'today' | 'week' | 'month' | 'all'
  searchQuery: string
}

// 场景状态配置
const statusConfig = {
  running: { label: '运行中', bgClass: 'bg-green-500/20', textClass: 'text-green-400', borderClass: 'border-green-500/30', dotClass: 'bg-green-400' },
  idle: { label: '空闲', bgClass: 'bg-blue-500/20', textClass: 'text-blue-400', borderClass: 'border-blue-500/30', dotClass: 'bg-blue-400' },
  maintenance: { label: '维护中', bgClass: 'bg-yellow-500/20', textClass: 'text-yellow-400', borderClass: 'border-yellow-500/30', dotClass: 'bg-yellow-400' },
  offline: { label: '离线', bgClass: 'bg-red-500/20', textClass: 'text-red-400', borderClass: 'border-red-500/30', dotClass: 'bg-red-400' }
}

export function SceneManagement() {
  const [scenes, setScenes] = useState<IndustrialScene[]>(mockScenes)
  const [selectedScene, setSelectedScene] = useState<IndustrialScene | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>('grid')
  const [showDetailPanel, setShowDetailPanel] = useState(false)
  const [selectedScenes, setSelectedScenes] = useState<string[]>([])
  const [showSidebar, setShowSidebar] = useState(false)
  const [filters, setFilters] = useState<FilterState>({
    status: '',
    type: [],
    timeRange: 'all',
    searchQuery: ''
  })
  
  // 沉浸式面板状态
  const [showSceneViewPanel, setShowSceneViewPanel] = useState(false)
  const [currentViewScene, setCurrentViewScene] = useState<IndustrialScene | null>(null)
  
  // 处理进入场景运行
  const handleEnterScene = useCallback((scene: IndustrialScene) => {
    setCurrentScene(scene)
    navigateToScene(scene.id, 'scene-runner')
  }, [setCurrentScene, navigateToScene])
  
  // 删除确认对话框状态
  const [deleteDialog, setDeleteDialog] = useState<{
    isOpen: boolean
    sceneId: string | null
    sceneName: string
    isBatch: boolean
  }>({
    isOpen: false,
    sceneId: null,
    sceneName: '',
    isBatch: false
  })
  
  const { success, error, warning, ToastContainer } = useToast()
  const { setCurrentScene, navigateToScene } = useScene()

  // 统计信息
  const stats = useMemo(() => ({
    total: scenes.length,
    running: scenes.filter(s => s.status === 'running').length,
    idle: scenes.filter(s => s.status === 'idle').length,
    maintenance: scenes.filter(s => s.status === 'maintenance').length,
    offline: scenes.filter(s => s.status === 'offline').length
  }), [scenes])

  // 快速访问场景（展示收藏的场景）
  const quickAccessScenes = useMemo(() => {
    const favorites = scenes.filter(s => s.isFavorite)
    if (favorites.length < 3) {
      const recentScenes = scenes
        .filter(s => !s.isFavorite)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 3 - favorites.length)
      return [...favorites, ...recentScenes]
    }
    return favorites.slice(0, 3)
  }, [scenes])

  // 筛选场景
  const filteredScenes = useMemo(() => {
    let result = [...scenes]

    // 搜索过滤
    if (filters.searchQuery) {
      const query = filters.searchQuery.toLowerCase()
      result = result.filter(scene =>
        scene.name.toLowerCase().includes(query) ||
        scene.description.toLowerCase().includes(query) ||
        scene.tags.some(tag => tag.toLowerCase().includes(query))
      )
    }

    // 状态过滤
    if (filters.status && filters.status !== 'all') {
      result = result.filter(scene => scene.status === filters.status)
    }

    // 时间过滤
    if (filters.timeRange !== 'all') {
      const now = new Date()
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
      
      result = result.filter(scene => {
        const created = new Date(scene.createdAt)
        switch (filters.timeRange) {
          case 'today':
            return created >= today
          case 'week':
            const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000)
            return created >= weekAgo
          case 'month':
            const monthAgo = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000)
            return created >= monthAgo
          default:
            return true
        }
      })
    }

    // 类型过滤（基于标签）
    if (filters.type.length > 0) {
      result = result.filter(scene =>
        filters.type.some(type => scene.tags.includes(type))
      )
    }

    return result
  }, [scenes, filters])

  const handleSceneClick = (scene: IndustrialScene) => {
    setSelectedScene(scene)
    setShowDetailPanel(true)
  }

  const handleSelectScene = (sceneId: string) => {
    setSelectedScenes(prev =>
      prev.includes(sceneId)
        ? prev.filter(id => id !== sceneId)
        : [...prev, sceneId]
    )
  }

  const handleSelectAll = () => {
    if (selectedScenes.length === filteredScenes.length) {
      setSelectedScenes([])
    } else {
      setSelectedScenes(filteredScenes.map(s => s.id))
    }
  }

  // 预览场景
  const handlePreviewScene = useCallback((scene: IndustrialScene) => {
    setCurrentViewScene(scene)
    setShowSceneViewPanel(true)
  }, [])

  // 删除单个场景
  const handleDeleteScene = (sceneId: string, sceneName: string) => {
    setDeleteDialog({
      isOpen: true,
      sceneId,
      sceneName,
      isBatch: false
    })
  }

  // 批量删除
  const handleBatchDelete = () => {
    if (selectedScenes.length === 0) {
      warning('未选择场景', '请先选择要删除的场景')
      return
    }
    setDeleteDialog({
      isOpen: true,
      sceneId: null,
      sceneName: `${selectedScenes.length} 个场景`,
      isBatch: true
    })
  }

  // 确认删除
  const confirmDelete = () => {
    if (deleteDialog.isBatch) {
      setScenes(prev => prev.filter(scene => !selectedScenes.includes(scene.id)))
      success('批量删除成功', `已删除 ${selectedScenes.length} 个场景`)
      setSelectedScenes([])
    } else if (deleteDialog.sceneId) {
      setScenes(prev => prev.filter(scene => scene.id !== deleteDialog.sceneId))
      success('删除成功', `已删除场景：${deleteDialog.sceneName}`)
    }
    setDeleteDialog({ isOpen: false, sceneId: null, sceneName: '', isBatch: false })
  }

  // 复制场景
  const handleCopyScene = useCallback((scene: IndustrialScene) => {
    const newScene: IndustrialScene = {
      ...scene,
      id: `scene-${Date.now()}`,
      name: `${scene.name} (副本)`,
      createdAt: new Date(),
      likes: 0,
      isFavorite: false,
      lastUpdate: '刚刚'
    }
    setScenes(prev => [newScene, ...prev])
    success('复制成功', `已创建场景副本：${newScene.name}`)
  }, [success])

  // 切换收藏
  const handleToggleFavorite = (sceneId: string) => {
    setScenes(prev => prev.map(scene =>
      scene.id === sceneId
        ? { ...scene, isFavorite: !scene.isFavorite, likes: scene.isFavorite ? scene.likes - 1 : scene.likes + 1 }
        : scene
    ))
  }

  // 重置筛选
  const handleResetFilters = () => {
    setFilters({
      status: '',
      type: [],
      timeRange: 'all',
      searchQuery: ''
    })
  }

  return (
    <div className="h-full overflow-y-auto relative">
      {/* Toast通知容器 */}
      <ToastContainer />
      
      {/* 删除确认对话框 */}
      <ConfirmDialog
        isOpen={deleteDialog.isOpen}
        onClose={() => setDeleteDialog({ isOpen: false, sceneId: null, sceneName: '', isBatch: false })}
        onConfirm={confirmDelete}
        title={deleteDialog.isBatch ? '批量删除场景' : '删除场景'}
        message={`确定要删除${deleteDialog.sceneName}吗？此操作无法撤销。`}
        confirmText="删除"
        variant="danger"
      />

      {/* 背景光晕效果 */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-[#A855F7]/10 rounded-full blur-[150px]"></div>
        <div className="absolute bottom-1/4 right-1/4 w-[400px] h-[400px] bg-[#EC4899]/10 rounded-full blur-[120px]"></div>
      </div>

      <div className="relative z-10 p-6 space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-2xl font-bold">
              <span className="bg-gradient-to-r from-white via-[#A855F7] to-[#EC4899] bg-clip-text text-transparent">
                场景管理
              </span>
            </h2>
            <p className="text-gray-400 mt-1 text-sm">管理和配置您的数字孪生场景</p>
          </div>

          <div className="flex items-center gap-3">
            <button 
              onClick={() => warning('导入功能', '该功能正在开发中')}
              className="px-4 py-2 bg-white/5 border border-white/10 rounded-lg text-gray-300 hover:bg-white/10 hover:text-white text-sm transition-all active:scale-95"
              aria-label="导入场景"
            >
              导入
            </button>
            <button 
              onClick={() => warning('导出功能', '该功能正在开发中')}
              className="px-4 py-2 bg-white/5 border border-white/10 rounded-lg text-gray-300 hover:bg-white/10 hover:text-white text-sm transition-all active:scale-95"
              aria-label="导出场景"
            >
              导出
            </button>
            <button 
              onClick={() => success('新建场景', '场景创建功能已打开')}
              className="px-5 py-2.5 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-xl hover:from-[#7C3AED] hover:to-[#DB2777] transition-all shadow-lg shadow-purple-500/20 flex items-center gap-2 active:scale-95"
              aria-label="新建场景"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              <span>新建场景</span>
            </button>
          </div>
        </div>

        {/* 操作栏 */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1">
            {/* 搜索框 */}
            <div className="relative flex-1 max-w-md">
              <input
                type="text"
                placeholder="搜索场景..."
                value={filters.searchQuery}
                onChange={(e) => setFilters({ ...filters, searchQuery: e.target.value })}
                className="w-full px-4 py-2 pl-10 bg-white/5 border border-white/10 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/50 focus:ring-2 focus:ring-[#A855F7]/20 transition-all"
                aria-label="搜索场景"
              />
              <svg className="w-5 h-5 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>

            {/* 状态筛选 */}
            <select 
              value={filters.status}
              onChange={(e) => setFilters({ ...filters, status: e.target.value })}
              className="px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-gray-300 focus:outline-none focus:border-[#A855F7]/50"
              aria-label="状态筛选"
            >
              <option value="">全部状态</option>
              <option value="running">运行中</option>
              <option value="idle">空闲</option>
              <option value="maintenance">维护中</option>
              <option value="offline">离线</option>
            </select>

            {/* 筛选按钮 */}
            <button
              onClick={() => setShowSidebar(!showSidebar)}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-all ${
                showSidebar 
                  ? 'bg-[#A855F7]/20 border-[#A855F7]/50 text-white' 
                  : 'bg-white/5 border-white/10 text-gray-300 hover:border-[#A855F7]/50 hover:text-white'
              }`}
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
              </svg>
              <span className="text-sm">筛选</span>
            </button>
          </div>

          {/* 视图切换 */}
          <div className="flex items-center bg-white/5 border border-white/10 rounded-lg overflow-hidden">
            <button
              onClick={() => setViewMode('grid')}
              className={`px-3 py-2 transition-all ${
                viewMode === 'grid' 
                  ? 'bg-[#A855F7]/20 text-white' 
                  : 'text-gray-400 hover:text-white'
              }`}
              aria-label="网格视图"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
              </svg>
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`px-3 py-2 transition-all ${
                viewMode === 'list' 
                  ? 'bg-[#A855F7]/20 text-white' 
                  : 'text-gray-400 hover:text-white'
              }`}
              aria-label="列表视图"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`px-3 py-2 transition-all ${
                viewMode === 'table' 
                  ? 'bg-[#A855F7]/20 text-white' 
                  : 'text-gray-400 hover:text-white'
              }`}
              aria-label="表格视图"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M3 14h18M3 18h18M3 6h18" />
              </svg>
            </button>
          </div>
        </div>

        {/* 批量操作栏 */}
        {selectedScenes.length > 0 && (
          <div className="bg-[#A855F7]/20 border border-[#A855F7]/50 rounded-xl p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-white font-medium">已选择 {selectedScenes.length} 个场景</span>
              <button
                onClick={() => setSelectedScenes([])}
                className="text-sm text-gray-400 hover:text-white transition-colors"
              >
                取消选择
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button 
                onClick={() => warning('导出功能', '该功能正在开发中')}
                className="px-4 py-1.5 bg-white/10 text-white rounded-lg hover:bg-white/20 text-sm transition-all active:scale-95"
              >
                导出
              </button>
              <button
                onClick={handleBatchDelete}
                className="px-4 py-1.5 bg-red-500/20 text-red-400 rounded-lg hover:bg-red-500/30 text-sm transition-all border border-red-500/30 active:scale-95"
              >
                删除
              </button>
            </div>
          </div>
        )}

        {/* 主内容区域 */}
        <div className="flex gap-6">
          {/* 筛选侧边栏 */}
          {showSidebar && (
            <SceneFilterSidebar
              filters={filters}
              onFilterChange={setFilters}
              stats={stats}
              onClose={() => setShowSidebar(false)}
            />
          )}

          {/* 主内容 */}
          <div className={`flex-1 space-y-6 ${showSidebar ? '' : 'w-full'}`}>
            {/* 快速访问区 */}
            {quickAccessScenes.length > 0 && (
              <QuickAccessSection 
                scenes={quickAccessScenes} 
                onToggleFavorite={handleToggleFavorite}
              />
            )}

            {/* 全部场景 */}
            <div>
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-white">
                  全部场景 
                  <span className="text-sm font-normal text-gray-400 ml-2">
                    ({filteredScenes.length})
                  </span>
                </h3>
                {filters.status || filters.type.length > 0 || filters.timeRange !== 'all' ? (
                  <button
                    onClick={handleResetFilters}
                    className="text-sm text-gray-400 hover:text-white transition-colors"
                  >
                    重置筛选
                  </button>
                ) : null}
              </div>

              {/* 场景列表 */}
              {filteredScenes.length === 0 ? (
                <div className="text-center py-12">
                  <div className="text-6xl mb-4">🔍</div>
                  <p className="text-gray-400">没有找到匹配的场景</p>
                  <button
                    onClick={handleResetFilters}
                    className="mt-4 text-[#A855F7] hover:text-[#C084FC] transition-colors"
                  >
                    清除筛选条件
                  </button>
                </div>
              ) : viewMode === 'table' ? (
                /* 表格视图 */
                <div className="bg-[#1A1A2E]/60 backdrop-blur-xl border border-white/10 rounded-2xl overflow-hidden shadow-2xl">
                  <table className="w-full">
                    <thead className="bg-white/5 border-b border-white/10">
                      <tr>
                        <th className="w-12 p-4">
                          <input
                            type="checkbox"
                            checked={selectedScenes.length === filteredScenes.length && filteredScenes.length > 0}
                            onChange={handleSelectAll}
                            className="w-4 h-4 rounded border-white/30 bg-white/5 text-[#A855F7] focus:ring-0 focus:ring-offset-0"
                            aria-label="全选"
                          />
                        </th>
                        <th className="text-left p-4 text-sm font-medium text-gray-400">场景名称</th>
                        <th className="text-left p-4 text-sm font-medium text-gray-400">状态</th>
                        <th className="text-left p-4 text-sm font-medium text-gray-400">设备数</th>
                        <th className="text-left p-4 text-sm font-medium text-gray-400">作者</th>
                        <th className="text-left p-4 text-sm font-medium text-gray-400">更新时间</th>
                        <th className="text-left p-4 text-sm font-medium text-gray-400">操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredScenes.map(scene => {
                        const status = statusConfig[scene.status]
                        return (
                          <tr key={scene.id} className="border-b border-white/5 hover:bg-white/5 transition-colors">
                            <td className="p-4">
                              <input
                                type="checkbox"
                                checked={selectedScenes.includes(scene.id)}
                                onChange={() => handleSelectScene(scene.id)}
                                className="w-4 h-4 rounded border-white/30 bg-white/5 text-[#A855F7] focus:ring-0 focus:ring-offset-0"
                                aria-label="选择场景"
                              />
                            </td>
                            <td className="p-4">
                              <div className="flex items-center gap-3">
                                <span className="text-2xl">{scene.thumbnail}</span>
                                <div>
                                  <div className="text-white font-medium">{scene.name}</div>
                                  <div className="text-gray-500 text-sm">{scene.description.substring(0, 50)}...</div>
                                </div>
                              </div>
                            </td>
                            <td className="p-4">
                              <span className={`px-2.5 py-1 rounded-full text-xs font-medium border ${status.bgClass} ${status.textClass} ${status.borderClass} relative`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${status.dotClass} inline-block mr-1`} />
                                {status.label}
                                {scene.status === 'running' && (
                                  <span className="absolute inset-0 rounded-full animate-ping opacity-20 bg-green-400" />
                                )}
                              </span>
                            </td>
                            <td className="p-4 text-gray-300">{scene.assetCount} 个</td>
                            <td className="p-4 text-gray-300">{scene.author}</td>
                            <td className="p-4 text-gray-300">{scene.lastUpdate}</td>
                            <td className="p-4">
                              <button 
                                onClick={() => handleEnterScene(scene)}
                                className="px-4 py-2 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-lg text-sm hover:from-[#7C3AED] hover:to-[#DB2777] transition-all shadow-lg active:scale-95"
                                aria-label="进入场景"
                              >
                                进入
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : viewMode === 'list' ? (
                /* 列表视图 */
                <div className="space-y-3">
                  {filteredScenes.map(scene => {
                    const status = statusConfig[scene.status]
                    return (
                      <div
                        key={scene.id}
                        className="group bg-[#252530]/80 backdrop-blur-sm border border-white/10 rounded-xl overflow-hidden transition-all duration-300 hover:border-[#A855F7]/50 hover:shadow-lg hover:shadow-purple-500/10 cursor-pointer flex items-center p-4 gap-4"
                      >
                        {/* 选择框 */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            handleSelectScene(scene.id)
                          }}
                          className={`shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center transition-all ${
                            selectedScenes.includes(scene.id)
                              ? 'bg-[#A855F7] border-[#A855F7]'
                              : 'bg-black/20 border-white/30 hover:border-white/50'
                          }`}
                          aria-label={selectedScenes.includes(scene.id) ? '取消选择' : '选择场景'}
                        >
                          {selectedScenes.includes(scene.id) && (
                            <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                            </svg>
                          )}
                        </button>

                        {/* 缩略图 */}
                        <div className="relative w-14 h-14 bg-gradient-to-br from-[#1A1A2E] to-[#252530] rounded-lg flex items-center justify-center shrink-0">
                          <span className="text-3xl">{scene.thumbnail}</span>
                        </div>

                        {/* 信息 */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <h3 className="text-base font-semibold text-white group-hover:text-[#C084FC] transition-colors truncate">
                              {scene.name}
                            </h3>
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                handleToggleFavorite(scene.id)
                              }}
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
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${status.bgClass} ${status.textClass} ${status.borderClass}`}>
                              {status.label}
                            </span>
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
                        <div className="shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button
                            onClick={() => handleEnterScene(scene)}
                            className="px-4 py-2 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-lg text-sm hover:from-[#7C3AED] hover:to-[#DB2777] transition-all shadow-lg active:scale-95"
                          >
                            进入
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                /* 网格视图 */
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {filteredScenes.map(scene => {
                    const status = statusConfig[scene.status]
                    return (
                      <div
                        key={scene.id}
                        className="group bg-[#252530]/80 backdrop-blur-sm border border-white/10 rounded-2xl overflow-hidden transition-all duration-300 hover:border-[#A855F7]/50 hover:shadow-lg hover:shadow-purple-500/10 hover:-translate-y-1"
                      >
                        {/* 缩略图 */}
                        <div
                          onClick={() => handleSceneClick(scene)}
                          className="relative h-36 bg-gradient-to-br from-[#1A1A2E] to-[#252530] flex items-center justify-center overflow-hidden cursor-pointer"
                        >
                          <div className="absolute inset-0 bg-gradient-to-br from-[#A855F7]/10 to-[#EC4899]/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                          <span className="text-6xl transition-transform duration-300 group-hover:scale-110 drop-shadow-lg">{scene.thumbnail}</span>

                          {/* 状态徽章 */}
                          <div className="absolute top-3 right-3">
                            <span className={`px-2.5 py-1 rounded-full text-xs font-medium border backdrop-blur-sm ${status.bgClass} ${status.textClass} ${status.borderClass} relative ${scene.status === 'running' ? '' : ''}`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${status.dotClass} inline-block mr-1`} />
                              {status.label}
                              {scene.status === 'running' && (
                                <span className="absolute inset-0 rounded-full animate-ping opacity-20 bg-green-400" />
                              )}
                            </span>
                          </div>

                          {/* 选择框 */}
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              handleSelectScene(scene.id)
                            }}
                            className={`absolute top-3 left-3 w-6 h-6 rounded-lg border-2 flex items-center justify-center transition-all ${
                              selectedScenes.includes(scene.id)
                                ? 'bg-[#A855F7] border-[#A855F7]'
                                : 'bg-black/20 border-white/30 hover:border-white/50'
                            }`}
                            aria-label={selectedScenes.includes(scene.id) ? '取消选择' : '选择场景'}
                          >
                            {selectedScenes.includes(scene.id) && (
                              <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                              </svg>
                            )}
                          </button>

                          {/* 收藏按钮 */}
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              handleToggleFavorite(scene.id)
                            }}
                            className={`
                              absolute bottom-3 left-3 p-2 backdrop-blur-sm rounded-lg transition-all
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
                        </div>

                        {/* 内容 */}
                        <div className="p-4">
                          <h3 className="text-lg font-semibold text-white mb-2 group-hover:text-[#C084FC] transition-colors">{scene.name}</h3>
                          <p className="text-gray-400 text-sm mb-4 line-clamp-2">{scene.description}</p>

                          {/* 元信息 */}
                          <div className="flex items-center justify-between text-sm mb-4">
                            <div className="flex items-center text-gray-400">
                              <svg className="w-4 h-4 mr-1.5 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                              </svg>
                              <span>{scene.assetCount} 个设备</span>
                            </div>
                            <div className="flex items-center text-gray-400">
                              <span>{scene.lastUpdate}</span>
                            </div>
                          </div>

                          {/* 操作按钮 */}
                          <div className="flex items-center gap-2">
                            {/* 场景详情按钮 */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                handlePreviewScene(scene)
                              }}
                              className="px-4 py-2 bg-white/5 hover:bg-white/10 text-gray-300 text-sm font-medium rounded-xl border border-white/10 transition-all flex items-center gap-2"
                            >
                              <span>详情</span>
                            </button>
                            
                            {/* 进入运行按钮 */}
                            <button
                              onClick={(e) => {
                                e.stopPropagation()
                                handleEnterScene(scene)
                              }}
                              className="flex-1 px-4 py-2 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] hover:from-[#7C3AED] hover:to-[#DB2777] text-white text-sm font-medium rounded-xl shadow-lg shadow-purple-500/20 transition-all flex items-center justify-center gap-2"
                            >
                              <span>进入场景</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 详情面板 */}
      {showDetailPanel && selectedScene && (
        <SceneDetailPanel
          scene={selectedScene}
          onClose={() => {
            setShowDetailPanel(false)
            setSelectedScene(null)
          }}
        />
      )}

      {/* 沉浸式场景视图面板 */}
      {showSceneViewPanel && currentViewScene && (
        <SceneViewPanel
          scene={currentViewScene}
          onClose={() => {
            setShowSceneViewPanel(false)
            setCurrentViewScene(null)
          }}
          onUpdate={(updates) => {
            // 更新场景列表中的数据
            setScenes(prev => prev.map(s => 
              s.id === currentViewScene.id ? { ...s, ...updates } : s
            ))
            success('保存成功', '场景信息已更新')
          }}
        />
      )}
    </div>
  )
}
