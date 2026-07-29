'use client'

import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { ApiConfig, ModelCapability, OutputPortType } from '@/types/model-configs'

interface ApiConfigModalProps {
  mode: 'add' | 'edit'
  config?: ApiConfig | null
  onClose: () => void
  onSave: (config: Omit<ApiConfig, 'id' | 'createdAt' | 'updatedAt'>) => void
}

const CAPABILITY_OPTIONS: { value: ModelCapability; label: string; icon: string }[] = [
  { value: 'text_generation', label: '文本生成', icon: '📝' },
  { value: 'code_completion', label: '代码补全', icon: '💻' },
  { value: 'function_calling', label: '函数调用', icon: '🔧' },
  { value: 'image_understanding', label: '图像理解', icon: '🎨' },
  { value: 'web_search', label: '联网搜索', icon: '🌐' },
  { value: 'data_analysis', label: '数据分析', icon: '📊' }
]

const OUTPUT_PORT_OPTIONS: { value: OutputPortType; label: string }[] = [
  { value: 'text', label: '纯文本' },
  { value: 'json', label: 'JSON结构化' },
  { value: 'streaming', label: '流式输出' },
  { value: 'batch', label: '批处理' }
]

export function ApiConfigModal({ mode, config, onClose, onSave }: ApiConfigModalProps) {
  const [formData, setFormData] = useState({
    name: '',
    url: '',
    apiKey: '',
    modelName: '',
    capabilities: [] as ModelCapability[],
    contextWindow: undefined as number | undefined,
    outputPort: 'text' as OutputPortType
  })
  const [showApiKey, setShowApiKey] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [showAdvanced, setShowAdvanced] = useState(false)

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
        url: config.url,
        apiKey: config.apiKey || '',
        modelName: config.modelName,
        capabilities: config.capabilities || [],
        contextWindow: config.contextWindow,
        outputPort: config.outputPort || 'text'
      })
      // 如果有高级选项数据，自动展开
      if (config.capabilities?.length || config.contextWindow || config.outputPort) {
        setShowAdvanced(true)
      }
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
    if (!formData.name || !formData.url || !formData.modelName) {
      setValidationError('请填写所有必填字段')
      return
    }

    // 验证 URL 格式
    try {
      new URL(formData.url)
    } catch {
      setValidationError('请输入有效的 URL 地址')
      return
    }

    onSave(formData)
  }

  const handleCapabilityToggle = (capability: ModelCapability) => {
    const newCapabilities = formData.capabilities.includes(capability)
      ? formData.capabilities.filter(c => c !== capability)
      : [...formData.capabilities, capability]
    setFormData({ ...formData, capabilities: newCapabilities })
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
          className="w-[480px] max-h-[80vh] bg-[#1A1A2E]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-300"
          onClick={e => e.stopPropagation()}
        >
          {/* 标题栏 */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
            <h2 className="text-xl font-semibold text-white flex items-center gap-2">
              <span className="text-2xl">✨</span>
              {mode === 'add' ? '添加 API 配置' : '编辑 API 配置'}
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
            {/* 验证错误提示 */}
            {validationError && (
              <div className="flex items-center gap-2 px-4 py-3 bg-red-500/10 border border-red-500/30 rounded-lg text-red-400 text-sm">
                <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                {validationError}
              </div>
            )}

            {/* 基本信息 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <svg className="w-5 h-5 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                基本信息
              </h3>

              <div className="space-y-4">
                {/* API 名称 */}
                <div className="group">
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    API 名称 <span className="text-[#EC4899]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={e => { setFormData({ ...formData, name: e.target.value }); setValidationError(null) }}
                      placeholder="例如：OpenAI GPT-4"
                      className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all"
                      autoFocus
                    />
                  </div>
                </div>

                {/* API URL */}
                <div className="group">
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    API URL <span className="text-[#EC4899]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                    <input
                      type="text"
                      value={formData.url}
                      onChange={e => { setFormData({ ...formData, url: e.target.value }); setValidationError(null) }}
                      placeholder="https://api.openai.com/v1"
                      className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 安全设置 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <svg className="w-5 h-5 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
                安全设置
              </h3>

              <div className="space-y-4">
                {/* API Key */}
                <div className="group">
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    API Key
                    <span className="text-gray-500 text-xs ml-2">(可选)</span>
                  </label>
                  <div className="relative">
                    <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                    <input
                      type={showApiKey ? 'text' : 'password'}
                      value={formData.apiKey}
                      onChange={e => setFormData({ ...formData, apiKey: e.target.value })}
                      placeholder="sk-xxxxxxxxxxxxx"
                      className="relative w-full px-4 py-3 pr-12 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white transition-colors"
                      aria-label={showApiKey ? '隐藏' : '显示'}
                    >
                      {showApiKey ? (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                        </svg>
                      ) : (
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                {/* 模型名称 */}
                <div className="group">
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    模型名称 <span className="text-[#EC4899]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                    <input
                      type="text"
                      value={formData.modelName}
                      onChange={e => { setFormData({ ...formData, modelName: e.target.value }); setValidationError(null) }}
                      placeholder="例如：gpt-4"
                      className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 高级选项 */}
            <div className="space-y-4">
              {/* 折叠按钮 */}
              <button
                type="button"
                onClick={() => setShowAdvanced(!showAdvanced)}
                className="w-full flex items-center justify-between px-4 py-3 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 transition-all"
              >
                <span className="text-lg font-semibold text-white flex items-center gap-2">
                  <svg className="w-5 h-5 text-[#10B981]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                  高级选项
                  <span className="text-xs text-gray-500 font-normal">(选填)</span>
                </span>
                <svg 
                  className={`w-5 h-5 text-gray-400 transition-transform duration-300 ${showAdvanced ? 'rotate-180' : ''}`} 
                  fill="none" 
                  stroke="currentColor" 
                  viewBox="0 0 24 24"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>

              {/* 折叠内容 */}
              <div className={`transition-all duration-300 ease-in-out overflow-hidden ${showAdvanced ? 'max-h-[1000px] opacity-100' : 'max-h-0 opacity-0'}`}>
                <div className="space-y-4 pl-4">
                  
                  {/* 模型能力 */}
                  <div>
                    <label className="block text-sm font-medium text-gray-300 mb-3">
                      模型能力
                      <span className="text-gray-500 text-xs ml-2">(可多选)</span>
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {CAPABILITY_OPTIONS.map((option) => (
                        <label
                          key={option.value}
                          className={`flex items-center gap-2 px-3 py-2 rounded-lg border transition-all cursor-pointer ${
                            formData.capabilities.includes(option.value)
                              ? 'bg-[#A855F7]/20 border-[#A855F7]/60 text-white'
                              : 'bg-white/5 border-white/10 text-gray-400 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={formData.capabilities.includes(option.value)}
                            onChange={() => handleCapabilityToggle(option.value)}
                            className="sr-only"
                          />
                          <span className="text-lg">{option.icon}</span>
                          <span className="text-xs">{option.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {/* 上下文窗口 */}
                  <div className="group">
                    <label className="block text-sm font-medium text-gray-300 mb-2">
                      上下文窗口
                      <span className="text-gray-500 text-xs ml-2">(tokens)</span>
                    </label>
                    <div className="relative max-w-xs">
                      <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                      <input
                        type="number"
                        value={formData.contextWindow || ''}
                        onChange={e => setFormData({ 
                          ...formData, 
                          contextWindow: e.target.value ? parseInt(e.target.value) : undefined 
                        })}
                        placeholder="例如：4096, 8192, 128000"
                        className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all"
                      />
                    </div>
                    <p className="text-xs text-gray-500 mt-1.5 flex items-center gap-1">
                      <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      限制模型处理的最大 token 数量
                    </p>
                  </div>

                  {/* 输出端口 */}
                  <div className="group">
                    <label className="block text-sm font-medium text-gray-300 mb-2">
                      输出端口
                    </label>
                    <div className="relative max-w-xs">
                      <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                      <select
                        value={formData.outputPort}
                        onChange={e => setFormData({ 
                          ...formData, 
                          outputPort: e.target.value as OutputPortType 
                        })}
                        className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white focus:outline-none focus:border-[#A855F7]/60 transition-all appearance-none cursor-pointer"
                      >
                        {OUTPUT_PORT_OPTIONS.map(option => (
                          <option key={option.value} value={option.value} className="bg-[#1A1A2E]">
                            {option.label}
                          </option>
                        ))}
                      </select>
                      <svg className="w-5 h-5 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                      </svg>
                    </div>
                  </div>
                </div>
              </div>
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
