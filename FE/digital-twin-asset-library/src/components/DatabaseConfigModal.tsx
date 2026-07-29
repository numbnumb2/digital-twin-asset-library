'use client'

import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { DatabaseConfig, DatabaseType } from '@/types/model-configs'

interface DatabaseConfigModalProps {
  mode: 'add' | 'edit'
  config?: DatabaseConfig | null
  onClose: () => void
  onSave: (config: Omit<DatabaseConfig, 'id' | 'createdAt' | 'updatedAt'>) => void
}

export function DatabaseConfigModal({ mode, config, onClose, onSave }: DatabaseConfigModalProps) {
  const [formData, setFormData] = useState({
    name: '',
    type: 'PostgreSQL' as DatabaseType,
    host: 'localhost',
    port: 5432,
    databaseName: '',
    username: '',
    password: ''
  })
  const [testingConnection, setTestingConnection] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const [testResult, setTestResult] = useState<{
    status: 'success' | 'error' | null
    message?: string
  } | null>(null)

  const databaseTypeOptions: { value: DatabaseType; label: string; defaultPort: number }[] = [
    { value: 'MySQL', label: 'MySQL', defaultPort: 3306 },
    { value: 'PostgreSQL', label: 'PostgreSQL', defaultPort: 5432 },
    { value: 'MongoDB', label: 'MongoDB', defaultPort: 27017 }
  ]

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
        type: config.type,
        host: config.host,
        port: config.port,
        databaseName: config.databaseName,
        username: config.username,
        password: config.password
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

  const handleTypeChange = (type: DatabaseType) => {
    const selected = databaseTypeOptions.find(opt => opt.value === type)
    setFormData({ 
      ...formData, 
      type, 
      port: selected?.defaultPort || 5432 
    })
  }

  const handleTestConnection = async () => {
    if (!formData.host || !formData.databaseName) {
      setTestResult({
        status: 'error',
        message: '请填写主机地址和数据库名称'
      })
      return
    }

    setTestingConnection(true)
    setTestResult(null)
    
    try {
      // TODO: 对接后端API测试连接
      await new Promise(resolve => setTimeout(resolve, 1500))
      
      // 模拟测试结果
      const isSuccess = Math.random() > 0.3
      
      setTestResult({
        status: isSuccess ? 'success' : 'error',
        message: isSuccess 
          ? `成功连接到 ${formData.host}:${formData.port}/${formData.databaseName}` 
          : '无法访问数据库，请检查网络配置或认证信息'
      })
    } catch (error) {
      setTestResult({
        status: 'error',
        message: '连接测试失败，请稍后重试'
      })
    } finally {
      setTestingConnection(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    
    // 验证必填字段
    if (!formData.name || !formData.host || !formData.databaseName) {
      setValidationError('请填写所有必填字段')
      return
    }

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
          className="w-[500px] max-h-[85vh] bg-[#1A1A2E]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-300"
          onClick={e => e.stopPropagation()}
        >
          {/* 标题栏 */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
            <h2 className="text-xl font-semibold text-white flex items-center gap-2">
              <span className="text-2xl">🗄️</span>
              {mode === 'add' ? '添加数据库连接' : '编辑数据库连接'}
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
            {/* 测试结果反馈卡片 */}
            {testResult && (
              <div className={`flex items-start gap-3 p-4 rounded-xl border ${
                testResult.status === 'success' 
                  ? 'bg-green-500/10 border-green-500/30' 
                  : 'bg-red-500/10 border-red-500/30'
              }`}>
                <div className={`flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center ${
                  testResult.status === 'success' ? 'bg-green-500/20' : 'bg-red-500/20'
                }`}>
                  {testResult.status === 'success' ? (
                    <svg className="w-6 h-6 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                  ) : (
                    <svg className="w-6 h-6 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <h4 className={`font-medium ${
                    testResult.status === 'success' ? 'text-green-400' : 'text-red-400'
                  }`}>
                    {testResult.status === 'success' ? '连接成功' : '连接失败'}
                  </h4>
                  <p className="text-sm text-gray-400 mt-1">{testResult.message}</p>
                </div>
                <button
                  onClick={() => setTestResult(null)}
                  className="p-1 rounded-lg hover:bg-white/10 transition-colors text-gray-400 hover:text-white"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            )}

            {/* 基本信息 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <svg className="w-5 h-5 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                连接信息
              </h3>

              <div className="grid grid-cols-2 gap-4">
                {/* 连接名称 */}
                <div className="group">
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    连接名称 <span className="text-[#EC4899]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={e => { setFormData({ ...formData, name: e.target.value }); setValidationError(null) }}
                      placeholder="生产数据库"
                      className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all"
                      autoFocus
                    />
                  </div>
                </div>

                {/* 数据库类型 */}
                <div className="group">
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    数据库类型
                  </label>
                  <div className="relative">
                    <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                    <select
                      value={formData.type}
                      onChange={e => handleTypeChange(e.target.value as DatabaseType)}
                      className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white focus:outline-none focus:border-[#A855F7]/60 transition-all appearance-none cursor-pointer"
                    >
                      {databaseTypeOptions.map(opt => (
                        <option key={opt.value} value={opt.value} className="bg-[#1A1A2E]">
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <svg className="w-5 h-5 text-gray-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </div>

                {/* 主机地址 */}
                <div className="group">
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    主机地址 <span className="text-[#EC4899]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                    <input
                      type="text"
                      value={formData.host}
                      onChange={e => { setFormData({ ...formData, host: e.target.value }); setValidationError(null) }}
                      placeholder="localhost"
                      className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all"
                    />
                  </div>
                </div>

                {/* 端口 */}
                <div className="group">
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    端口
                  </label>
                  <div className="relative">
                    <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={formData.port}
                      onChange={e => {
                        const port = parseInt(e.target.value)
                        if (!isNaN(port)) {
                          const clampedPort = Math.max(1, Math.min(65535, port))
                          setFormData({ ...formData, port: clampedPort })
                        }
                      }}
                      onBlur={e => {
                        const port = parseInt(e.target.value)
                        if (isNaN(port) || port < 1) {
                          const defaultPort = databaseTypeOptions.find(o => o.value === formData.type)?.defaultPort || 5432
                          setFormData({ ...formData, port: defaultPort })
                        } else if (port > 65535) {
                          setFormData({ ...formData, port: 65535 })
                        }
                      }}
                      placeholder="5432"
                      className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all"
                    />
                  </div>
                  <p className="text-xs text-gray-500 mt-1">有效范围: 1 - 65535</p>
                </div>

                {/* 数据库名 */}
                <div className="group col-span-2">
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    数据库名 <span className="text-[#EC4899]">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                    <input
                      type="text"
                      value={formData.databaseName}
                      onChange={e => { setFormData({ ...formData, databaseName: e.target.value }); setValidationError(null) }}
                      placeholder="digital_twin_prod"
                      className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 认证信息 */}
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <svg className="w-5 h-5 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
                认证信息
              </h3>

              <div className="grid grid-cols-2 gap-4">
                {/* 用户名 */}
                <div className="group">
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    用户名
                  </label>
                  <div className="relative">
                    <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                    <input
                      type="text"
                      value={formData.username}
                      onChange={e => setFormData({ ...formData, username: e.target.value })}
                      placeholder="root"
                      className="relative w-full px-4 py-3 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all"
                    />
                  </div>
                </div>

                {/* 密码 */}
                <div className="group">
                  <label className="block text-sm font-medium text-gray-300 mb-2">
                    密码
                  </label>
                  <div className="relative">
                    <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-focus-within:opacity-30 blur-sm transition-opacity duration-300"></div>
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={formData.password}
                      onChange={e => setFormData({ ...formData, password: e.target.value })}
                      placeholder="••••••••"
                      className="relative w-full px-4 py-3 pr-12 bg-[#1A1A2E]/60 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:border-[#A855F7]/60 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg hover:bg-white/10 transition-colors text-gray-400 hover:text-white"
                    >
                      {showPassword ? (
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
              </div>
            </div>
          </form>

          {/* 底部按钮 */}
          <div className="px-6 py-4 border-t border-white/10 flex gap-3">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testingConnection}
              className="px-4 py-2.5 bg-white/5 border border-white/10 text-white rounded-xl hover:bg-white/10 transition-all font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {testingConnection ? (
                <span className="flex items-center gap-2">
                  <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  测试中...
                </span>
              ) : (
                '测试连接'
              )}
            </button>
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
