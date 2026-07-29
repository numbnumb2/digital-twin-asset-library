'use client'

import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { SkillConfig, ReferenceFile } from '@/types/model-configs'
import { FileUploadZone } from './FileUploadZone'

interface SkillConfigModalProps {
  mode: 'add' | 'edit'
  config?: SkillConfig | null
  onClose: () => void
  onSave: (config: Omit<SkillConfig, 'id' | 'createdAt' | 'updatedAt'>) => void
}

export function SkillConfigModal({ mode, config, onClose, onSave }: SkillConfigModalProps) {
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    codeContent: '',
    toolCallType: '',
    references: [] as ReferenceFile[]
  })
  const [fieldErrors, setFieldErrors] = useState({
    name: '',
    description: '',
    codeContent: '',
    toolCallType: ''
  })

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
        codeContent: config.codeContent,
        toolCallType: config.toolCallType,
        references: config.references || []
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    
    // 验证必填字段
    const errors = {
      name: !formData.name ? '请填写 Skill 名称' : '',
      description: !formData.description ? '请填写描述' : '',
      codeContent: !formData.codeContent ? '请填写代码内容' : '',
      toolCallType: !formData.toolCallType ? '请填写工具调用形式' : ''
    }
    
    setFieldErrors(errors)
    
    if (Object.values(errors).some(e => e)) return

    onSave(formData)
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
              <span className="text-2xl">⚡</span>
              {mode === 'add' ? '添加 Skill 配置' : '编辑 Skill 配置'}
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
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* 基本信息 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <svg className="w-5 h-5 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                基本信息
              </h3>

              <div className="space-y-4">
                {/* Skill 名称 */}
                <div className="group">
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    Skill 名称 <span className="text-[#EC4899]">*</span>
                  </label>
                  <div className="relative max-w-md">
                    <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={e => { setFormData({ ...formData, name: e.target.value }); setFieldErrors({ ...fieldErrors, name: '' }) }}
                      placeholder="例如：代码生成助手"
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
                      placeholder="简要描述这个 Skill 的功能"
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
                  <div className="relative">
                    <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                    <input
                      type="text"
                      value={formData.toolCallType}
                      onChange={e => { setFormData({ ...formData, toolCallType: e.target.value }); setFieldErrors({ ...fieldErrors, toolCallType: '' }) }}
                      placeholder="例如：function_call、prompt_template 或其他自定义形式"
                      className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all"
                    />
                  </div>
                  {fieldErrors.toolCallType && (
                    <p className="text-red-400 text-xs mt-1">{fieldErrors.toolCallType}</p>
                  )}
                </div>
              </div>
            </div>

            {/* 代码配置 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <svg className="w-5 h-5 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                </svg>
                代码配置
              </h3>

              <div className="group">
                <div className="relative">
                  <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                  <textarea
                    value={formData.codeContent}
                    onChange={e => { setFormData({ ...formData, codeContent: e.target.value }); setFieldErrors({ ...fieldErrors, codeContent: '' }) }}
                    placeholder="在此输入函数代码或提示模板..."
                    rows={8}
                    className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all font-mono text-sm resize-none"
                  />
                </div>
                {fieldErrors.codeContent && (
                  <p className="text-red-400 text-xs mt-1">{fieldErrors.codeContent}</p>
                )}
              </div>
            </div>

            {/* 参考资料 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <svg className="w-5 h-5 text-[#F59E0B]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                参考资料
              </h3>

              <FileUploadZone
                files={formData.references}
                onFilesChange={(files) => setFormData({ ...formData, references: files })}
              />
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
              className="flex-1 py-2.5 bg-gradient-to-r from-[#A855F7] to-[#EC4899] text-white rounded-xl hover:from-[#7C3AED] hover:to-[#DB2777] transition-all font-medium shadow-lg"
            >
              {mode === 'add' ? '添加配置' : '保存修改'}
            </button>
          </div>
        </div>
      </div>
    </>,
    document.body
  )
}
