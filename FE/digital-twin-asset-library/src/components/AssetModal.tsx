'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { useAssets, Asset, TechnicalParam } from '@/context/AssetContext'
import { Toast } from './Toast'

interface AssetModalProps {
  mode: 'add' | 'edit'
  asset?: Asset | null
  onClose: () => void
}

export function AssetModal({ mode, asset, onClose }: AssetModalProps) {
  const { addAsset, updateAsset, deviceTypes, sceneTypes } = useAssets()

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    code: '',
    csharpCode: '',
    deviceType: '',
    sceneType: '',
    thumbnail: '📦',
  })

  const [modelFile, setModelFile] = useState<File | null>(null)
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [showConfirmDialog, setShowConfirmDialog] = useState(false)
  const [activeTab, setActiveTab] = useState<'basic' | 'model' | 'code' | 'params'>('basic')

  // 技术参数
  const [technicalParams, setTechnicalParams] = useState<TechnicalParam[]>([])

  // 脏状态检测：保存初始表单快照
  const initialFormRef = useRef<string>('')
  const formRef = useRef<HTMLFormElement>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)

  // 检测表单是否被修改
  const isDirty = useCallback(() => {
    if (!initialFormRef.current) return false
    return JSON.stringify(formData) !== initialFormRef.current
  }, [formData])

  // 防止滚动穿透
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])

  // 编辑模式回填数据
  useEffect(() => {
    if (mode === 'edit' && asset) {
      const initialData = {
        name: asset.name,
        description: asset.description,
        code: asset.code,
        csharpCode: asset.csharpCode || '',
        deviceType: asset.deviceType,
        sceneType: asset.sceneType,
        thumbnail: asset.thumbnail,
      }
      setFormData(initialData)
      setTechnicalParams(asset.technicalParams || [])
      initialFormRef.current = JSON.stringify(initialData)
    }
  }, [mode, asset])

  // 添加模式初始化快照
  useEffect(() => {
    if (mode === 'add') {
      initialFormRef.current = JSON.stringify(formData)
    }
  }, [mode]) // eslint-disable-line react-hooks/exhaustive-deps

  // 键盘快捷键：Esc 关闭，Ctrl+S 保存
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Esc 关闭
      if (e.key === 'Escape') {
        if (showConfirmDialog) {
          setShowConfirmDialog(false)
          return
        }
        handleTryClose()
        return
      }

      // Ctrl+S / Cmd+S 保存
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault()
        formRef.current?.requestSubmit()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [formData, mode, asset, showConfirmDialog]) // eslint-disable-line react-hooks/exhaustive-deps

  // 尝试关闭（含脏状态检测）
  const handleTryClose = useCallback(() => {
    if (isDirty()) {
      setShowConfirmDialog(true)
    } else {
      onClose()
    }
  }, [isDirty, onClose])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // 内联验证：替换 alert
    if (!formData.name.trim()) {
      setValidationError('请输入资产名称')
      nameInputRef.current?.focus()
      nameInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }

    setValidationError(null)

    const assetData: Omit<Asset, 'id' | 'createdAt'> = {
      name: formData.name,
      description: formData.description,
      code: formData.code,
      csharpCode: formData.csharpCode,
      deviceType: formData.deviceType || deviceTypes.find(dt => dt.isDefault)?.id || '',
      sceneType: formData.sceneType || sceneTypes.find(st => st.isDefault)?.id || '',
      thumbnail: formData.thumbnail,
      modelFile: modelFile?.name || asset?.modelFile,
      modelUrl: asset?.modelUrl,
      technicalParams: technicalParams.filter(p => p.key && p.value),
    }

    let success = false
    if (mode === 'add') {
      success = await addAsset(assetData)
    } else if (asset) {
      success = await updateAsset(asset.id, assetData as Partial<Asset>)
    }

    if (success) {
      // 显示成功 Toast
      setToast({
        message: mode === 'add' ? '资产添加成功' : '资产保存成功',
        type: 'success',
      })

      // 延迟关闭，让用户看到 Toast
      setTimeout(() => {
        onClose()
      }, 600)
    } else {
      setToast({
        message: mode === 'add' ? '添加失败，请重试' : '保存失败，请重试',
        type: 'error',
      })
    }
  }

  const handleModelFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setModelFile(file)
    }
  }

  const thumbnailEmojis = ['🤖', '📡', '🦾', '➡️', '🎛️', '📷', '🔧', '📦', '🏭', '⚡', '🔬', '🛡️']

  return createPortal(
    <>
      {/* 背景遮罩 - 使用 handleTryClose 替代直接 onClose */}
      <div className="fixed inset-0 z-[200] bg-black/60 backdrop-blur-md transition-opacity duration-300" onClick={handleTryClose} />

      {/* Toast 通知 */}
      {toast && (
        <div className="fixed top-4 right-4 z-[300]">
          <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />
        </div>
      )}

      {/* 未保存确认对话框 */}
      {showConfirmDialog && (
        <div className="fixed inset-0 z-[250] flex items-center justify-center" onClick={(e) => { if (e.target === e.currentTarget) setShowConfirmDialog(false) }}>
          <div className="bg-[#0D0D0F] rounded-2xl border border-white/10 shadow-2xl p-6 max-w-sm w-full mx-4 animate-modal-in">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-[#F59E0B]/20 rounded-xl flex items-center justify-center">
                <svg className="w-5 h-5 text-[#F59E0B]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
                </svg>
              </div>
              <h3 className="text-lg font-semibold text-white">未保存的更改</h3>
            </div>
            <p className="text-gray-400 text-sm mb-6">你有未保存的修改。离开此页面将丢失所有更改，是否继续？</p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowConfirmDialog(false)}
                className="flex-1 px-4 py-2.5 bg-white/5 border border-white/10 text-gray-300 rounded-xl hover:bg-white/10 hover:border-[#A855F7]/50 hover:text-white transition-all text-sm"
              >
                继续编辑
              </button>
              <button
                onClick={() => {
                  setShowConfirmDialog(false)
                  onClose()
                }}
                className="flex-1 px-4 py-2.5 bg-gradient-to-r from-[#F59E0B] to-[#D97706] text-white rounded-xl hover:from-[#D97706] hover:to-[#B45309] transition-all text-sm font-medium"
              >
                放弃更改
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 居中容器 */}
      <div className="fixed inset-0 flex items-center justify-center p-4 z-[200] pointer-events-none">
        {/* 模态框主体 */}
        <div className="relative bg-[#0D0D0F] rounded-2xl shadow-2xl max-w-4xl w-full max-h-[calc(100vh-2rem)] flex flex-col transform transition-all duration-300 animate-modal-in border border-white/10 pointer-events-auto">
          {/* 顶部渐变装饰 */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#8B5CF6] via-[#EC4899] to-[#A855F7] z-10"></div>

          {/* 背景光效 */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none rounded-2xl">
            <div className="absolute -top-20 -right-20 w-40 h-40 bg-[#A855F7]/20 rounded-full blur-3xl"></div>
            <div className="absolute -bottom-20 -left-20 w-40 h-40 bg-[#EC4899]/20 rounded-full blur-3xl"></div>
          </div>

          {/* Modal Header - 固定在顶部 */}
          <div className="shrink-0 relative bg-gradient-to-r from-[#A855F7]/20 to-[#EC4899]/20 px-8 pt-8 pb-6 border-b border-white/10">
            <button
              onClick={handleTryClose}
              className="absolute top-4 right-4 p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-all"
              title="关闭 (Esc)"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-[#A855F7] to-[#EC4899] rounded-xl flex items-center justify-center">
                <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={mode === 'add' ? "M12 4v16m8-8H4" : "M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"} />
                </svg>
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">
                  {mode === 'add' ? '添加新资产' : '编辑资产'}
                </h2>
                <p className="text-gray-400 text-sm">填写资产详细信息</p>
              </div>
            </div>
          </div>

          {/* Content - 可滚动区域 */}
          <div className="flex-1 overflow-hidden flex flex-col">
            {/* 内部标签页 */}
            <div className="shrink-0 flex border-b border-white/10 bg-[#1A1A2E]/20 px-8">
              {([
                { id: 'basic' as const, label: '基本信息', icon: 'M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z', color: '#A855F7' },
                { id: 'model' as const, label: '模型与外观', icon: 'M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z', color: '#EC4899' },
                { id: 'params' as const, label: '技术参数', icon: 'M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z', color: '#10b981' },
                { id: 'code' as const, label: '控制代码', icon: 'M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4', color: '#8B5CF6' },
              ]).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-2 py-3 px-4 text-sm font-medium transition-all border-b-2 -mb-px ${
                    activeTab === tab.id
                      ? 'text-white border-current bg-white/5'
                      : 'text-gray-500 border-transparent hover:text-gray-300 hover:bg-white/[0.02]'
                  }`}
                  style={activeTab === tab.id ? { borderColor: tab.color } : undefined}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" style={activeTab === tab.id ? { color: tab.color } : undefined}>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={tab.icon} />
                  </svg>
                  {tab.label}
                  {tab.id === 'code' && (formData.code || formData.csharpCode) && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#10b981]"></span>
                  )}
                  {tab.id === 'params' && technicalParams.length > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#10b981]"></span>
                  )}
                </button>
              ))}
            </div>

            {/* 标签页内容 - 可滚动 */}
            <div className="flex-1 overflow-y-auto p-8 space-y-6 modal-scroll-area">
              <form ref={formRef} onSubmit={handleSubmit} className="relative space-y-6">
                {/* Tab: 基本信息 + 分类 */}
                {activeTab === 'basic' && (
                  <>
                    {/* Basic Information */}
                    <div className="space-y-4">
                      <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                        <svg className="w-5 h-5 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        基本信息
                      </h3>

                      <div className="space-y-4">
                        <div className="group">
                          <label className="block text-sm font-medium text-gray-300 mb-2">资产名称 <span className="text-[#EC4899]">*</span></label>
                          <div className="relative">
                            <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                            <input
                              ref={nameInputRef}
                              type="text"
                              value={formData.name}
                              onChange={e => { setFormData({ ...formData, name: e.target.value }); setValidationError(null) }}
                              placeholder="输入资产名称"
                              className={`relative w-full px-4 py-3 bg-[#1A1A2E]/60 border rounded-xl text-white placeholder-gray-500 focus:outline-none transition-all ${validationError ? 'border-[#EF4444] focus:border-[#EF4444]/60' : 'border-white/10 focus:border-[#A855F7]/60'}`}
                            />
                          </div>
                          {/* 内联验证错误提示 - 替代 alert */}
                          {validationError && (
                            <div className="mt-2 flex items-center gap-1.5 text-[#EF4444] text-xs animate-fade-in">
                              <svg className="w-3.5 h-3.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
                              </svg>
                              {validationError}
                            </div>
                          )}
                        </div>

                        <div className="group">
                          <label className="block text-sm font-medium text-gray-300 mb-2">设备描述</label>
                          <div className="relative">
                            <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                            <textarea
                              value={formData.description}
                              onChange={e => setFormData({ ...formData, description: e.target.value })}
                              placeholder="详细描述该设备的用途和特性..."
                              rows={3}
                              className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all resize-none"
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Classification */}
                    <div className="space-y-4">
                      <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                        <svg className="w-5 h-5 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
                        </svg>
                        分类设置
                      </h3>

                      <div className="grid grid-cols-2 gap-4">
                        <div className="group">
                          <label className="block text-sm font-medium text-gray-300 mb-2">设备类型</label>
                          <div className="relative">
                            <select
                              value={formData.deviceType}
                              onChange={e => setFormData({ ...formData, deviceType: e.target.value })}
                              className="w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white focus:outline-none focus:border-[#A855F7]/60 transition-all appearance-none cursor-pointer"
                            >
                              <option value="" className="bg-[#1A1A2E]">选择设备类型</option>
                              {deviceTypes.map(type => (
                                <option key={type.id} value={type.id} className="bg-[#1A1A2E]">
                                  {type.icon} {type.name}
                                </option>
                              ))}
                            </select>
                            <svg className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                          </div>
                        </div>

                        <div className="group">
                          <label className="block text-sm font-medium text-gray-300 mb-2">工业场景</label>
                          <div className="relative">
                            <select
                              value={formData.sceneType}
                              onChange={e => setFormData({ ...formData, sceneType: e.target.value })}
                              className="w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white focus:outline-none focus:border-[#A855F7]/60 transition-all appearance-none cursor-pointer"
                            >
                              <option value="" className="bg-[#1A1A2E]">选择工业场景</option>
                              {sceneTypes.map(type => (
                                <option key={type.id} value={type.id} className="bg-[#1A1A2E]">
                                  {type.icon} {type.name}
                                </option>
                              ))}
                            </select>
                            <svg className="absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                          </div>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {/* Tab: 模型文件 + 缩略图 */}
                {activeTab === 'model' && (
                  <>
                    {/* Model File */}
                    <div className="space-y-4">
                      <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                        <svg className="w-5 h-5 text-[#8B5CF6]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 10l-2 1m0 0l-2-1m2 1v2.5M20 7l-2 1m2-1l-2-1m2 1v2.5M14 4l-2-1-2 1M4 7l2-1M4 7l2 1M4 7v2.5M12 21l-2-1m2 1l2-1m-2 1v-2.5M6 18l-2-1v-2.5M18 18l2-1v-2.5" />
                        </svg>
                        3D模型文件
                      </h3>

                      <div className="group relative">
                        <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-hover:opacity-20 blur-sm transition-opacity duration-300"></div>
                        <div className="relative border-2 border-dashed border-white/20 rounded-xl p-8 text-center hover:border-[#A855F7]/50 transition-all bg-[#1A1A2E]/30">
                          <input
                            type="file"
                            accept=".fbx,.obj,.gltf,.glb"
                            onChange={handleModelFileChange}
                            className="hidden"
                            id="model-file-input"
                          />
                          <label htmlFor="model-file-input" className="cursor-pointer">
                            <div className="w-16 h-16 mx-auto mb-4 bg-gradient-to-br from-[#A855F7]/20 to-[#EC4899]/20 rounded-xl flex items-center justify-center border border-white/10">
                              <svg className="w-8 h-8 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                              </svg>
                            </div>
                            <p className="text-gray-300 mb-2">点击上传3D模型文件</p>
                            <p className="text-gray-500 text-sm">支持 FBX, OBJ, GLTF, GLB 格式</p>
                            {modelFile && (
                              <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-[#A855F7]/20 border border-[#A855F7]/30 rounded-lg">
                                <svg className="w-4 h-4 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                </svg>
                                <span className="text-[#C084FC] text-sm">{modelFile.name}</span>
                              </div>
                            )}
                            {!modelFile && mode === 'edit' && asset?.modelFile && (
                              <div className="mt-4 inline-flex items-center gap-2 px-4 py-2 bg-[#10b981]/15 border border-[#10b981]/25 rounded-lg">
                                <svg className="w-4 h-4 text-[#10b981]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                </svg>
                                <span className="text-[#34D399] text-sm">已有模型: {asset.modelFile}</span>
                              </div>
                            )}
                          </label>
                        </div>
                      </div>
                    </div>

                    {/* Thumbnail */}
                    <div className="space-y-4">
                      <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                        <svg className="w-5 h-5 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                        </svg>
                        缩略图选择
                      </h3>

                      <div className="flex flex-wrap gap-2">
                        {thumbnailEmojis.map(emoji => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => setFormData({ ...formData, thumbnail: emoji })}
                            className={`w-12 h-12 text-2xl rounded-xl transition-all duration-200 ${
                              formData.thumbnail === emoji
                                ? 'bg-gradient-to-br from-[#A855F7] to-[#EC4899] shadow-lg shadow-purple-500/30 scale-110'
                                : 'bg-[#1A1A2E]/60 border border-white/10 hover:border-[#A855F7]/50 hover:scale-105'
                            }`}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {/* Tab: 控制代码 */}
                {activeTab === 'code' && (
                  <div className="space-y-4">
                    <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                      <svg className="w-5 h-5 text-[#8B5CF6]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                      </svg>
                      控制代码
                      {(formData.code || formData.csharpCode) && (
                        <span className="text-xs font-normal px-2 py-0.5 bg-[#8B5CF6]/20 text-[#C084FC] rounded-full">
                          已填写
                        </span>
                      )}
                    </h3>

                    <div className="space-y-4">
                      <div className="group">
                        <label className="block text-sm font-medium text-gray-300 mb-2">JavaScript/TypeScript</label>
                        <div className="relative">
                          <div className="absolute -inset-0.5 bg-gradient-to-r from-[#8B5CF6] via-[#EC4899] to-[#8B5CF6] rounded-xl opacity-0 group-focus-within:opacity-20 blur-sm transition-opacity duration-300"></div>
                          <textarea
                            value={formData.code}
                            onChange={e => setFormData({ ...formData, code: e.target.value })}
                            placeholder="// 输入设备控制代码..."
                            rows={12}
                            className="relative w-full px-4 py-3 bg-[#0D0D0F]/80 border border-white/10 rounded-xl text-green-400 placeholder-gray-600 focus:outline-none focus:border-[#A855F7]/60 transition-all resize-none font-mono text-sm leading-relaxed"
                          />
                        </div>
                      </div>

                      <div className="group">
                        <label className="block text-sm font-medium text-gray-300 mb-2">Unity C#（可选）</label>
                        <div className="relative">
                          <div className="absolute -inset-0.5 bg-gradient-to-r from-[#8B5CF6] via-[#EC4899] to-[#8B5CF6] rounded-xl opacity-0 group-focus-within:opacity-20 blur-sm transition-opacity duration-300"></div>
                          <textarea
                            value={formData.csharpCode}
                            onChange={e => setFormData({ ...formData, csharpCode: e.target.value })}
                            placeholder="// 输入Unity C#控制代码..."
                            rows={12}
                            className="relative w-full px-4 py-3 bg-[#0D0D0F]/80 border border-white/10 rounded-xl text-blue-400 placeholder-gray-600 focus:outline-none focus:border-[#A855F7]/60 transition-all resize-none font-mono text-sm leading-relaxed"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Tab: 技术参数 */}
                {activeTab === 'params' && (
                  <div className="space-y-4">
                    <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                      <svg className="w-5 h-5 text-[#10b981]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      技术参数
                      {technicalParams.length > 0 && (
                        <span className="text-xs font-normal px-2 py-0.5 bg-[#10b981]/20 text-[#34D399] rounded-full">
                          {technicalParams.length} 项
                        </span>
                      )}
                    </h3>

                    <div className="space-y-3">
                      {technicalParams.map((param, index) => (
                        <div key={index} className="flex gap-2 items-start">
                          <div className="flex-1 grid grid-cols-3 gap-2">
                            <input
                              type="text"
                              value={param.key}
                              onChange={e => {
                                const updated = [...technicalParams]
                                updated[index].key = e.target.value
                                setTechnicalParams(updated)
                              }}
                              placeholder="参数键"
                              className="px-3 py-2 bg-[#1A1A2E]/60 border border-white/10 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-[#10b981]/60 transition-all text-sm"
                            />
                            <input
                              type="text"
                              value={param.label}
                              onChange={e => {
                                const updated = [...technicalParams]
                                updated[index].label = e.target.value
                                setTechnicalParams(updated)
                              }}
                              placeholder="参数名称"
                              className="px-3 py-2 bg-[#1A1A2E]/60 border border-white/10 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-[#10b981]/60 transition-all text-sm"
                            />
                            <input
                              type="text"
                              value={param.value}
                              onChange={e => {
                                const updated = [...technicalParams]
                                updated[index].value = e.target.value
                                setTechnicalParams(updated)
                              }}
                              placeholder="参数值"
                              className="px-3 py-2 bg-[#1A1A2E]/60 border border-white/10 rounded-lg text-white placeholder-gray-500 focus:outline-none focus:border-[#10b981]/60 transition-all text-sm"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const updated = technicalParams.filter((_, i) => i !== index)
                              setTechnicalParams(updated)
                            }}
                            className="p-2 text-gray-400 hover:text-red-400 hover:bg-red-400/10 rounded-lg transition-all"
                            title="删除"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </div>
                      ))}

                      {technicalParams.length === 0 && (
                        <div className="text-center py-8 text-gray-500">
                          <svg className="w-12 h-12 mx-auto mb-3 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                          </svg>
                          <p className="text-sm">暂无技术参数</p>
                          <p className="text-xs mt-1">点击下方按钮添加参数</p>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setTechnicalParams([...technicalParams, { key: '', label: '', value: '' }])
                      }}
                      className="w-full px-4 py-2.5 bg-[#10b981]/10 border border-[#10b981]/30 text-[#34D399] rounded-xl hover:bg-[#10b981]/20 hover:border-[#10b981]/50 transition-all text-sm font-medium flex items-center justify-center gap-2"
                    >
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                      </svg>
                      添加参数
                    </button>
                  </div>
                )}
              </form>
            </div>
          </div>

          {/* Submit Button - 固定在底部 */}
          <div className="shrink-0 px-8 pb-8 pt-4 border-t border-white/10 bg-[#0D0D0F]">
            <div className="flex gap-4">
              <button
                type="button"
                onClick={handleTryClose}
                className="flex-1 px-6 py-3 bg-white/5 border border-white/10 text-gray-300 rounded-xl hover:bg-white/10 hover:border-[#A855F7]/50 hover:text-white transition-all duration-200"
              >
                取消
              </button>
              <button
                type="submit"
                onClick={() => formRef.current?.requestSubmit()}
                className="flex-1 px-6 py-3 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-xl hover:from-[#7C3AED] hover:to-[#DB2777] transition-all duration-200 shadow-lg shadow-purple-500/20 flex items-center justify-center gap-2"
                title="保存 (Ctrl+S)"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                {mode === 'add' ? '添加资产' : '保存修改'}
              </button>
            </div>
            {/* 快捷键提示 */}
            <div className="flex justify-center gap-4 mt-3">
              <span className="text-[10px] text-gray-600 flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 bg-white/5 border border-white/10 rounded text-[10px] font-mono">Esc</kbd> 关闭
              </span>
              <span className="text-[10px] text-gray-600 flex items-center gap-1">
                <kbd className="px-1.5 py-0.5 bg-white/5 border border-white/10 rounded text-[10px] font-mono">Ctrl+S</kbd> 保存
              </span>
            </div>
          </div>
        </div>
      </div>
    </>,
    document.body
  )
}
