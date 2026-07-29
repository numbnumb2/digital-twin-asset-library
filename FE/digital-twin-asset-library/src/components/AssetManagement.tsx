import { useState } from 'react'
import { useAssets, Asset } from '@/context/AssetContext'
import { ModelViewer } from './ModelViewer'
import { CategoryManagement } from './CategoryManagement'
import { AssetModal } from './AssetModal'
import { Toast } from './Toast'

export function AssetManagement() {
  const {
    assets,
    deviceTypes,
    sceneTypes,
    searchAssets,
    addAsset,
    deleteAsset,
  } = useAssets()

  const [searchQuery, setSearchQuery] = useState('')
  const [selectedDeviceType, setSelectedDeviceType] = useState('')
  const [selectedSceneType, setSelectedSceneType] = useState('')
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null)
  const [showCategoryManagement, setShowCategoryManagement] = useState(false)
  const [showEditModal, setShowEditModal] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')

  // Filter assets
  const filteredAssets = searchAssets(searchQuery, selectedDeviceType, selectedSceneType)

  const handleViewAsset = (asset: Asset) => {
    setSelectedAsset(asset)
  }

  const handleImportAsset = async () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.glb,.gltf,.fbx,.obj'

    input.onchange = async (e: Event) => {
      const target = e.target as HTMLInputElement
      const file = target.files?.[0]

      if (!file) return

      const fileName = file.name.replace(/\.[^/.]+$/, '')

      try {
        setIsUploading(true)
        setUploadProgress(0)

        const formData = new FormData()
        formData.append('file', file)

        const xhr = new XMLHttpRequest()

        xhr.upload.addEventListener('progress', (event) => {
          if (event.lengthComputable) {
            const percentComplete = (event.loaded / event.total) * 100
            setUploadProgress(percentComplete)
          }
        })

        xhr.addEventListener('load', async () => {
          const contentType = xhr.getResponseHeader('Content-Type') || ''
          
          if (xhr.status >= 200 && xhr.status < 300) {
            let uploadResult;
            
            // 在进行 JSON 解析前，加入 Content-Type 判断
            // 如果返回的是二进制/模型文件等非 JSON 内容，跳过解析以防报错
            if (contentType.includes('application/json')) {
              uploadResult = JSON.parse(xhr.responseText)
            } else {
              console.warn('非 JSON 响应，跳过解析:', contentType);
              uploadResult = {
                originalName: file.name,
                url: xhr.responseURL || ''
              };
            }
            
            const defaultDevice = deviceTypes.find(dt => dt.isDefault)
            const defaultScene = sceneTypes.find(st => st.isDefault)

            const newAsset = {
              name: fileName,
              description: `从文件 ${file.name} 导入的模型 (文件大小: ${(file.size / 1024 / 1024).toFixed(2)} MB)`,
              code: '// 请添加控制代码',
              csharpCode: '',
              deviceType: defaultDevice?.id || 'dt-other',
              sceneType: defaultScene?.id || 'st-other',
              thumbnail: '📦',
              modelFile: uploadResult.originalName,
              modelUrl: uploadResult.url,
            }

            const success = await addAsset(newAsset)
            if (success) {
              setToast({ message: `✅ 已成功导入模型: ${file.name}`, type: 'success' })
            } else {
              setToast({ message: `❌ 导入失败: ${file.name}`, type: 'error' })
            }
          } else {
            let errorMessage = 'Upload failed';
            if (contentType.includes('application/json')) {
              try {
                const errorData = JSON.parse(xhr.responseText)
                errorMessage = errorData.error || errorMessage;
              } catch (e) {
                console.error('Error parsing error response', e);
              }
            }
            throw new Error(errorMessage)
          }
        })

        xhr.addEventListener('error', () => {
          throw new Error('网络错误，请稍后重试')
        })

        xhr.open('POST', '/api/upload')
        xhr.send(formData)

      } catch (error) {
        console.error('Upload error:', error)
        setToast({ message: `❌ 上传失败: ${error instanceof Error ? error.message : '未知错误'}`, type: 'error' })
      } finally {
        setIsUploading(false)
        setUploadProgress(0)
      }
    }

    input.click()
  }

  const handleExportAllAssets = () => {
    const data = JSON.stringify(assets, null, 2)
    const blob = new Blob([data], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'assets_export.json'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="h-full overflow-y-auto relative">
      {/* 背景光晕效果 */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-[500px] h-[500px] bg-[#A855F7]/10 rounded-full blur-[150px]"></div>
        <div className="absolute bottom-1/4 right-1/4 w-[400px] h-[400px] bg-[#EC4899]/10 rounded-full blur-[120px]"></div>
      </div>

      <div className="relative z-10 px-6 py-8 sm:px-8 lg:px-12 xl:px-16 space-y-5">
        {/* 内容区域 - 限制最大宽度 */}
        <div className="max-w-7xl mx-auto space-y-5">
        {/* Toast 通知 */}
        {toast && (
          <Toast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast(null)}
          />
        )}

        {/* 上传进度条 */}
        {isUploading && (
          <div className="fixed top-4 left-1/2 transform -translate-x-1/2 bg-[#1A1A2E]/95 backdrop-blur-xl border border-[#A855F7]/30 px-6 py-4 rounded-2xl shadow-2xl z-[100] w-80 animate-notification-in">
            <div className="flex items-center justify-between mb-2">
              <span className="font-medium text-white">上传模型中...</span>
              <span className="text-sm text-[#A855F7] font-semibold">{Math.round(uploadProgress)}%</span>
            </div>
            <div className="w-full bg-white/10 rounded-full h-2 overflow-hidden">
              <div
                className="bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] h-full transition-all duration-300 ease-out rounded-full"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Header - 精简紧凑 */}
        <div className="flex justify-between items-center">
          <h2 className="text-2xl font-semibold">
            <span className="bg-gradient-to-r from-white via-[#A855F7] to-[#EC4899] bg-clip-text text-transparent">
              3D资产管理
            </span>
          </h2>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowCategoryManagement(true)}
              className="flex items-center gap-1.5 px-3 py-2 bg-white/5 border border-white/10 rounded-lg text-gray-400 hover:text-white hover:border-[#EC4899]/50 hover:bg-white/8 transition-all duration-200"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
              </svg>
              <span className="text-sm">分类</span>
            </button>

            <button
              onClick={handleImportAsset}
              disabled={isUploading}
              className="flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-[#EC4899] to-[#F472B6] text-white rounded-lg hover:from-[#DB2777] hover:to-[#EC4899] transition-all duration-200 shadow-lg shadow-pink-500/20 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
              <span className="text-sm font-medium">{isUploading ? '上传中...' : '导入'}</span>
            </button>

            <button
              onClick={handleExportAllAssets}
              className="p-2 bg-white/5 border border-white/10 rounded-lg text-gray-400 hover:text-white hover:border-[#EC4899]/50 hover:bg-white/8 transition-all duration-200"
              title="导出全部"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
            </button>
          </div>
        </div>

        {/* Search and Filter - 简化布局 */}
        <div className="bg-[#1A1A2E]/40 backdrop-blur-sm border border-white/5 rounded-xl p-4">
          <div className="flex items-center justify-between gap-4">
            {/* 左侧：搜索和筛选 */}
            <div className="flex items-center gap-3">
              {/* Search Input */}
              <div className="relative w-72 group">
                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                  <svg className="w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                <input
                  type="text"
                  placeholder="搜索资产..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-[#0D0D0F]/80 border border-white/5 rounded-lg text-white text-sm placeholder-gray-500 focus:outline-none focus:border-[#EC4899]/40 transition-all"
                />
              </div>

              {/* Device Type Select */}
              <select
                value={selectedDeviceType}
                onChange={e => setSelectedDeviceType(e.target.value)}
                className="px-3 py-2 bg-[#0D0D0F]/80 border border-white/5 rounded-lg text-gray-300 text-sm focus:outline-none focus:border-[#EC4899]/40 transition-all appearance-none cursor-pointer min-w-[120px]"
              >
                <option value="" className="bg-[#1A1A2E]">全部设备</option>
                {deviceTypes.map(type => (
                  <option key={type.id} value={type.id} className="bg-[#1A1A2E]">
                    {type.icon} {type.name}
                  </option>
                ))}
              </select>

              {/* Scene Type Select */}
              <select
                value={selectedSceneType}
                onChange={e => setSelectedSceneType(e.target.value)}
                className="px-3 py-2 bg-[#0D0D0F]/80 border border-white/5 rounded-lg text-gray-300 text-sm focus:outline-none focus:border-[#EC4899]/40 transition-all appearance-none cursor-pointer min-w-[120px]"
              >
                <option value="" className="bg-[#1A1A2E]">全部场景</option>
                {sceneTypes.map(type => (
                  <option key={type.id} value={type.id} className="bg-[#1A1A2E]">
                    {type.icon} {type.name}
                  </option>
                ))}
              </select>

              {/* Reset Button - 粉色系 */}
              <button
                onClick={() => {
                  setSearchQuery('')
                  setSelectedDeviceType('')
                  setSelectedSceneType('')
                }}
                className="px-3 py-2 bg-[#EC4899]/10 border border-[#EC4899]/20 rounded-lg text-[#F472B6] text-sm hover:bg-[#EC4899]/20 hover:border-[#EC4899]/40 transition-all"
              >
                重置
              </button>
            </div>

            {/* 右侧：统计和视图切换 */}
            <div className="flex items-center gap-4">
              {/* Stats Badge */}
              <div className="flex items-center gap-2 text-sm">
                <span className="px-2.5 py-1 bg-white/5 rounded-md text-gray-400">
                  共 <span className="text-white font-medium">{assets.length}</span> 项
                </span>
                {filteredAssets.length !== assets.length && (
                  <span className="px-2.5 py-1 bg-[#EC4899]/10 rounded-md text-[#F472B6]">
                    筛选 {filteredAssets.length} 项
                  </span>
                )}
              </div>

              {/* View Mode Toggle */}
              <div className="flex bg-[#0D0D0F]/60 border border-white/5 rounded-lg p-0.5">
                <button
                  onClick={() => setViewMode('grid')}
                  className={`p-1.5 rounded-md transition-all duration-200 ${
                    viewMode === 'grid'
                      ? 'bg-[#EC4899]/20 text-[#F472B6]'
                      : 'text-gray-500 hover:text-white'
                  }`}
                  title="网格视图"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zM14 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zM14 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z" />
                  </svg>
                </button>
                <button
                  onClick={() => setViewMode('list')}
                  className={`p-1.5 rounded-md transition-all duration-200 ${
                    viewMode === 'list'
                      ? 'bg-[#EC4899]/20 text-[#F472B6]'
                      : 'text-gray-500 hover:text-white'
                  }`}
                  title="列表视图"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Asset Grid/List */}
        {filteredAssets.length > 0 ? (
          viewMode === 'grid' ? (
            /* 网格视图 - 紧凑专业版 */
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
              {filteredAssets.map(asset => {
                const deviceType = deviceTypes.find(dt => dt.id === asset.deviceType)
                const sceneType = sceneTypes.find(st => st.id === asset.sceneType)

                return (
                  <div
                    key={asset.id}
                    className="group bg-[#1A1A2E]/60 backdrop-blur-sm border border-white/5 rounded-xl overflow-hidden transition-all duration-300 hover:border-[#EC4899]/30 hover:shadow-lg hover:shadow-pink-500/5 hover:-translate-y-0.5"
                  >
                    {/* Thumbnail - 更紧凑 */}
                    <div className="relative h-36 bg-gradient-to-br from-[#151520] to-[#1A1A2E] flex items-center justify-center overflow-hidden">
                      <div className="absolute inset-0 bg-gradient-to-br from-[#EC4899]/5 to-[#A855F7]/5 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
                      <span className="text-5xl transition-transform duration-300 group-hover:scale-105 drop-shadow-lg">{asset.thumbnail}</span>

                      {/* Quick Actions Overlay */}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D0F] via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-3">
                        <div className="flex items-center justify-between">
                          <div className="flex gap-1.5">
                            <button
                              onClick={() => handleViewAsset(asset)}
                              className="px-2.5 py-1 bg-white/10 backdrop-blur-md border border-white/10 text-white rounded-md text-xs hover:bg-white/20 transition-all"
                            >
                              预览
                            </button>
                            <button
                              onClick={() => {
                                setSelectedAsset(asset)
                                setShowEditModal(true)
                              }}
                              className="px-2.5 py-1 bg-gradient-to-r from-[#EC4899] to-[#F472B6] text-white rounded-md text-xs hover:from-[#DB2777] hover:to-[#EC4899] transition-all"
                            >
                              编辑
                            </button>
                          </div>
                          <button
                            onClick={async () => {
                              if (confirm('确定要删除这个资产吗？')) {
                                const success = await deleteAsset(asset.id)
                                if (success) {
                                  setToast({ message: '资产删除成功', type: 'success' })
                                } else {
                                  setToast({ message: '资产删除失败', type: 'error' })
                                }
                              }
                            }}
                            className="p-1.5 bg-red-500/20 backdrop-blur-md border border-red-400/20 text-red-400 rounded-md hover:bg-red-500/30 hover:text-red-300 transition-all"
                            title="删除"
                          >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Content - 精简 */}
                    <div className="p-3">
                      <h3 className="font-medium text-white text-sm truncate group-hover:text-[#F472B6] transition-colors">{asset.name}</h3>
                      
                      {/* Tags - 更紧凑 */}
                      <div className="flex items-center gap-1.5 mt-2">
                        {deviceType && (
                          <span className="inline-flex items-center px-1.5 py-0.5 bg-[#A855F7]/15 text-[#C084FC] text-[10px] rounded font-medium truncate max-w-[60px]">
                            {deviceType.icon} {deviceType.name}
                          </span>
                        )}
                        {sceneType && (
                          <span className="inline-flex items-center px-1.5 py-0.5 bg-[#EC4899]/15 text-[#F472B6] text-[10px] rounded font-medium truncate max-w-[60px]">
                            {sceneType.icon} {sceneType.name}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            /* 列表视图 - 简化 */
            <div className="bg-[#1A1A2E]/40 backdrop-blur-sm border border-white/5 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full">
                  <thead className="bg-[#151520]/50 border-b border-white/5">
                    <tr>
                      <th scope="col" className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        资产
                      </th>
                      <th scope="col" className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        设备类型
                      </th>
                      <th scope="col" className="px-5 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        场景类型
                      </th>
                      <th scope="col" className="px-5 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                        操作
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {filteredAssets.map(asset => {
                      const deviceType = deviceTypes.find(dt => dt.id === asset.deviceType)
                      const sceneType = sceneTypes.find(st => st.id === asset.sceneType)

                      return (
                        <tr key={asset.id} className="hover:bg-white/[0.02] transition-colors group">
                          <td className="px-5 py-3 whitespace-nowrap">
                            <div className="flex items-center">
                              <div className="flex-shrink-0 h-10 w-10 bg-[#151520] rounded-lg flex items-center justify-center border border-white/5 group-hover:border-[#EC4899]/20 transition-colors">
                                <span className="text-xl">{asset.thumbnail}</span>
                              </div>
                              <div className="ml-3">
                                <div className="text-sm font-medium text-white group-hover:text-[#F472B6] transition-colors">{asset.name}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap">
                            {deviceType && (
                              <span className="inline-flex items-center px-2 py-0.5 bg-[#A855F7]/15 text-[#C084FC] text-xs rounded font-medium">
                                {deviceType.icon} {deviceType.name}
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap">
                            {sceneType && (
                              <span className="inline-flex items-center px-2 py-0.5 bg-[#EC4899]/15 text-[#F472B6] text-xs rounded font-medium">
                                {sceneType.icon} {sceneType.name}
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3 whitespace-nowrap text-right text-sm font-medium">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => handleViewAsset(asset)}
                                className="p-1.5 rounded-md text-gray-500 hover:text-[#F472B6] hover:bg-[#EC4899]/10 transition-all"
                                title="预览"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                                </svg>
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedAsset(asset)
                                  setShowEditModal(true)
                                }}
                                className="p-1.5 rounded-md text-gray-500 hover:text-[#EC4899] hover:bg-[#EC4899]/10 transition-all"
                                title="编辑"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                </svg>
                              </button>
                              <button
                                onClick={async () => {
                                  if (confirm('确定要删除这个资产吗？')) {
                                    const success = await deleteAsset(asset.id)
                                    if (success) {
                                      setToast({ message: '资产删除成功', type: 'success' })
                                    } else {
                                      setToast({ message: '资产删除失败', type: 'error' })
                                    }
                                  }
                                }}
                                className="p-1.5 rounded-md text-gray-500 hover:text-red-400 hover:bg-red-400/10 transition-all"
                                title="删除"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : (
          /* 空状态 - 简化 */
          <div className="bg-[#1A1A2E]/40 backdrop-blur-sm border border-white/5 rounded-xl p-12 text-center">
            <div className="w-16 h-16 mx-auto mb-4 bg-[#EC4899]/10 rounded-full flex items-center justify-center border border-[#EC4899]/20">
              <svg className="w-8 h-8 text-[#F472B6]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
              </svg>
            </div>
            <h3 className="text-lg font-medium text-white mb-2">没有找到资产</h3>
            <p className="text-gray-500 text-sm mb-5">
              点击"导入"按钮上传新的3D模型
            </p>
            <button
              onClick={handleImportAsset}
              className="px-5 py-2 bg-gradient-to-r from-[#EC4899] to-[#F472B6] text-white rounded-lg hover:from-[#DB2777] hover:to-[#EC4899] transition-all duration-200 text-sm font-medium"
            >
              <div className="flex items-center gap-1.5">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                </svg>
                <span>导入模型</span>
              </div>
            </button>
          </div>
        )}

        {/* Modals */}
        {selectedAsset && !showEditModal && (
          <ModelViewer
            asset={selectedAsset}
            onClose={() => setSelectedAsset(null)}
            showEditModal={() => {
              setShowEditModal(true)
            }}
          />
        )}

        {showEditModal && selectedAsset && (
          <AssetModal
            mode="edit"
            asset={selectedAsset}
            onClose={() => {
              setShowEditModal(false)
              setSelectedAsset(null)
            }}
          />
        )}

        {showCategoryManagement && (
          <CategoryManagement onClose={() => setShowCategoryManagement(false)} />
        )}
        </div>
      </div>
    </div>
  )
}
