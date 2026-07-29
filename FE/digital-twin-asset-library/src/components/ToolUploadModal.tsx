'use client'

import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { ToolConfig, ToolFile } from '@/types/model-configs'

interface ToolUploadModalProps {
  mode: 'add' | 'edit'
  config?: ToolConfig | null
  onClose: () => void
  onSave: (config: Omit<ToolConfig, 'id' | 'createdAt' | 'updatedAt'>) => void
}

export function ToolUploadModal({ mode, config, onClose, onSave }: ToolUploadModalProps) {
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    callType: '',
    files: [] as File[]
  })
  
  const [fieldErrors, setFieldErrors] = useState({
    name: '',
    description: '',
    callType: '',
    files: ''
  })
  
  const [uploading, setUploading] = useState(false)

  // 防止滚动穿透
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])

  // 编辑模式回填数据
  useEffect(() => {
    if (mode === 'edit' && config) {
      setFormData({
        name: config.name,
        description: config.description,
        callType: config.callType,
        files: []
      })
    }
  }, [mode, config])

  // 键盘快捷键：Esc 关闭
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  const validateFile = (file: File): boolean => {
    const validExtensions = ['.py', '.js', '.json', '.yaml', '.yml', '.sh']
    const fileExt = file.name.toLowerCase().slice(file.name.lastIndexOf('.'))
    
    if (!validExtensions.includes(fileExt)) {
      setFieldErrors({ 
        ...fieldErrors, 
        files: `不支持的文件格式：${file.name}` 
      })
      return false
    }
    
    const maxSize = 10 * 1024 * 1024 // 10MB
    if (file.size > maxSize) {
      setFieldErrors({ 
        ...fieldErrors, 
        files: `文件过大（最大 10MB）：${file.name}` 
      })
      return false
    }
    
    return true
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const filesArray = Array.from(e.target.files)
      const validFiles = filesArray.filter(file => validateFile(file))
      
      if (validFiles.length > 0) {
        setFormData({ 
          ...formData, 
          files: [...formData.files, ...validFiles] 
        })
        setFieldErrors({ ...fieldErrors, files: '' })
      }
    }
  }

  const handleRemoveFile = (index: number) => {
    setFormData({
      ...formData,
      files: formData.files.filter((_, i) => i !== index)
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    // 验证必填字段
    const errors = {
      name: !formData.name ? '请填写工具名称' : '',
      description: !formData.description ? '请填写描述' : '',
      callType: !formData.callType ? '请填写工具调用形式' : '',
      files: formData.files.length === 0 ? '请至少上传一个文件' : ''
    }
    
    setFieldErrors(errors)
    
    if (Object.values(errors).some(e => e)) return
    
    setUploading(true)
    
    try {
      // TODO: 对接后端API上传文件
      await new Promise(resolve => setTimeout(resolve, 1000))
      
      // 创建 ToolFile 对象列表
      const toolFiles: ToolFile[] = formData.files.map((file, index) => ({
        id: `file-${Date.now()}-${index}`,
        name: file.name,
        size: file.size,
        type: file.name.substring(file.name.lastIndexOf('.')),
        uploadedAt: new Date().toISOString(),
        url: URL.createObjectURL(file) // Mock URL
      }))
      
      onSave({
        name: formData.name,
        description: formData.description,
        callType: formData.callType,
        files: toolFiles
      })
      
      onClose()
    } catch (error) {
      setFieldErrors({ ...fieldErrors, files: '上传失败，请重试' })
    } finally {
      setUploading(false)
    }
  }

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`
  }

  return createPortal(
    <>
      {/* 遮罩层 */}
      <div 
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[80] transition-opacity duration-300"
        onClick={onClose}
      />
      
      {/* 模态框主体 */}
      <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
        <div 
          className="w-[600px] max-h-[85vh] bg-[#1A1A2E]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-300"
          onClick={e => e.stopPropagation()}
        >
          {/* 标题栏 */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
            <h2 className="text-xl font-semibold text-white flex items-center gap-2">
              <span className="text-2xl">🔧</span>
              {mode === 'add' ? '添加工具' : '编辑工具'}
            </h2>
            <button
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-white/10 transition-colors text-gray-400 hover:text-white"
              aria-label="关闭"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* 表单区域 */}
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
            {/* 基本信息 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <svg className="w-5 h-5 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                基本信息
              </h3>

              {/* 工具名称 */}
              <div className="group">
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  工具名称 <span className="text-[#EC4899]">*</span>
                </label>
                <div className="relative max-w-md">
                  <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={e => { setFormData({ ...formData, name: e.target.value }); setFieldErrors({ ...fieldErrors, name: '' }) }}
                    placeholder="例如：天气查询"
                    className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all"
                    autoFocus
                  />
                </div>
                {fieldErrors.name && (
                  <p className="text-red-400 text-xs mt-1">{fieldErrors.name}</p>
                )}
              </div>

              {/* 描述 */}
              <div className="group">
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  描述 <span className="text-[#EC4899]">*</span>
                </label>
                <div className="relative">
                  <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                  <textarea
                    value={formData.description}
                    onChange={e => { setFormData({ ...formData, description: e.target.value }); setFieldErrors({ ...fieldErrors, description: '' }) }}
                    placeholder="描述该工具的功能和用法"
                    rows={4}
                    className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all resize-none"
                  />
                </div>
                {fieldErrors.description && (
                  <p className="text-red-400 text-xs mt-1">{fieldErrors.description}</p>
                )}
              </div>

              {/* 工具调用形式 */}
              <div className="group">
                <label className="block text-sm font-medium text-gray-300 mb-2">
                  工具调用形式 <span className="text-[#EC4899]">*</span>
                </label>
                <div className="relative max-w-md">
                  <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                  <input
                    type="text"
                    value={formData.callType}
                    onChange={e => { setFormData({ ...formData, callType: e.target.value }); setFieldErrors({ ...fieldErrors, callType: '' }) }}
                    placeholder="例如：function_call, api_endpoint, local_script"
                    className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all"
                  />
                </div>
                {fieldErrors.callType && (
                  <p className="text-red-400 text-xs mt-1">{fieldErrors.callType}</p>
                )}
              </div>
            </div>

            {/* 上传文件 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <svg className="w-5 h-5 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                </svg>
                上传文件
              </h3>

              {/* 文件上传区域 */}
              <div className="border-2 border-dashed border-white/20 hover:border-[#A855F7]/50 rounded-xl p-6 text-center cursor-pointer transition-all hover:bg-white/5">
                <input
                  type="file"
                  multiple
                  accept=".py,.js,.json,.yaml,.yml,.sh"
                  onChange={handleFileSelect}
                  className="hidden"
                  id="file-upload"
                />
                <label htmlFor="file-upload" className="cursor-pointer">
                  <div className="flex flex-col items-center gap-3">
                    <div className="w-12 h-12 rounded-full flex items-center justify-center bg-white/5 text-gray-400">
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                      </svg>
                    </div>
                    <div>
                      <p className="text-white font-medium">
                        点击选择文件或拖拽至此
                      </p>
                      <p className="text-sm text-gray-500 mt-1">
                        支持 .py, .js, .json, .yaml, .sh 等格式，单个文件 ≤ 10MB
                      </p>
                    </div>
                  </div>
                </label>
              </div>

              {fieldErrors.files && (
                <p className="text-red-400 text-xs">{fieldErrors.files}</p>
              )}

              {/* 已选文件列表 */}
              {formData.files.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-sm font-medium text-gray-400 flex items-center gap-2">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    已选择文件 ({formData.files.length})
                  </h4>
                  <div className="space-y-2">
                    {formData.files.map((file, index) => (
                      <div
                        key={index}
                        className="bg-white/5 border border-white/10 rounded-lg p-3 flex items-center gap-3"
                      >
                        <span className="text-2xl">📄</span>
                        <div className="flex-1 min-w-0">
                          <p className="text-white text-sm truncate">{file.name}</p>
                          <p className="text-xs text-gray-500">{formatFileSize(file.size)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveFile(index)}
                          className="p-1.5 text-gray-400 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-all"
                          title="移除"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </form>

          {/* 底部按钮 */}
          <div className="px-6 py-4 border-t border-white/10 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 bg-white/5 border border-white/10 text-white rounded-xl hover:bg-white/10 transition-all font-medium"
            >
              取消
            </button>
            <button
              onClick={handleSubmit}
              disabled={uploading}
              className="flex-1 py-2.5 bg-gradient-to-r from-[#A855F7] to-[#EC4899] text-white rounded-xl hover:from-[#7C3AED] hover:to-[#DB2777] transition-all font-medium shadow-lg disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {uploading ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  保存中...
                </span>
              ) : (
                mode === 'add' ? '添加工具' : '保存修改'
              )}
            </button>
          </div>
        </div>
      </div>
    </>,
    document.body
  )
}
