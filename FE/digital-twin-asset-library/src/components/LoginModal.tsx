'use client'

import { useState, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '@/context/AuthContext'

interface LoginModalProps {
  isOpen: boolean
  onClose: () => void
}

export function LoginModal({ isOpen, onClose }: LoginModalProps) {
  const [activeTab, setActiveTab] = useState<'sms' | 'password'>('sms')
  const [formData, setFormData] = useState({
    username: '',
    password: '',
    phone: '',
    code: ''
  })
  const [isLoading, setIsLoading] = useState(false)
  const [countdown, setCountdown] = useState(0)
  const { login } = useAuth()

  // 防止滚动穿透
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden'
    } else {
      document.body.style.overflow = ''
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [isOpen])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)

    try {
      if (activeTab === 'sms') {
        await new Promise(resolve => setTimeout(resolve, 1000))
        onClose()
      } else {
        const success = await login(formData.username, formData.password)
        if (success) {
          onClose()
        }
      }
    } catch (error) {
      console.error(error)
    }

    setIsLoading(false)
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target
    setFormData(prev => ({ ...prev, [name]: value }))
  }

  const handleSendCode = () => {
    setCountdown(60)
    const timer = setInterval(() => {
      setCountdown(prev => {
        if (prev <= 1) {
          clearInterval(timer)
          return 0
        }
        return prev - 1
      })
    }, 1000)
  }

  if (!isOpen) return null

  return createPortal(
    <div className="fixed inset-0 z-[100] overflow-y-auto py-4">
      {/* 背景遮罩 */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-md transition-opacity duration-300"
        onClick={onClose}
      />

      {/* 居中容器 */}
      <div className="relative min-h-full flex items-center justify-center px-4">
        {/* 模态框主体 - 紫粉渐变主题 */}
        <div className="relative bg-[#0D0D0F] rounded-2xl shadow-2xl max-w-md w-full max-h-[calc(100vh-2rem)] overflow-y-auto transform transition-all duration-300 scale-100 animate-modal-in border border-white/10">
        {/* 顶部渐变装饰 */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#8B5CF6] via-[#EC4899] to-[#A855F7]"></div>
        
        {/* 背景光效 */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute -top-20 -right-20 w-40 h-40 bg-[#A855F7]/20 rounded-full blur-3xl"></div>
          <div className="absolute -bottom-20 -left-20 w-40 h-40 bg-[#EC4899]/20 rounded-full blur-3xl"></div>
        </div>

        {/* Header */}
        <div className="relative px-8 pt-8 pb-6">
          <button
            onClick={onClose}
            className="absolute top-4 right-4 text-gray-400 hover:text-white transition-colors p-2 hover:bg-white/5 rounded-lg"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>

          <div className="text-center">
            {/* Logo */}
            <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-br from-[#8B5CF6] to-[#EC4899] rounded-2xl mb-4 shadow-lg shadow-purple-500/30">
              <svg className="w-8 h-8 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </div>
            <h2 className="text-2xl font-bold bg-gradient-to-r from-white via-[#A855F7] to-[#EC4899] bg-clip-text text-transparent">
              欢迎登录
            </h2>
            <p className="text-gray-400 text-sm mt-2">工业数字孪生资产库</p>
          </div>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="relative px-8 pb-8">
          {/* Tabs */}
          <div className="flex bg-white/5 rounded-xl p-1 mb-6 border border-white/5">
            <button
              type="button"
              onClick={() => setActiveTab('sms')}
              className={`flex-1 py-2.5 px-4 rounded-lg transition-all duration-300 text-sm font-medium ${
                activeTab === 'sms'
                  ? 'bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white shadow-lg'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              验证码登录
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('password')}
              className={`flex-1 py-2.5 px-4 rounded-lg transition-all duration-300 text-sm font-medium ${
                activeTab === 'password'
                  ? 'bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white shadow-lg'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              密码登录
            </button>
          </div>

          {/* Form Fields */}
          <div className="space-y-4">
            {activeTab === 'sms' ? (
              <>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <svg className="h-5 w-5 text-gray-500 group-focus-within:text-[#A855F7] transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                    </svg>
                  </div>
                  <input
                    type="tel"
                    name="phone"
                    placeholder="请输入手机号"
                    value={formData.phone}
                    onChange={handleInputChange}
                    className="w-full pl-11 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A855F7]/50 focus:border-[#A855F7]/50 transition-all text-gray-100 placeholder-gray-500"
                    required
                  />
                </div>
                <div className="flex space-x-3">
                  <div className="relative flex-1 group">
                    <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                      <svg className="h-5 w-5 text-gray-500 group-focus-within:text-[#A855F7] transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                      </svg>
                    </div>
                    <input
                      type="text"
                      name="code"
                      placeholder="请输入验证码"
                      value={formData.code}
                      onChange={handleInputChange}
                      className="w-full pl-11 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A855F7]/50 focus:border-[#A855F7]/50 transition-all text-gray-100 placeholder-gray-500"
                      required
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSendCode}
                    disabled={countdown > 0}
                    className="px-5 py-3 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-xl hover:from-[#7C3AED] hover:to-[#DB2777] transition-all disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap font-medium text-sm shadow-lg shadow-purple-500/20"
                  >
                    {countdown > 0 ? `${countdown}s` : '获取验证码'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <svg className="h-5 w-5 text-gray-500 group-focus-within:text-[#A855F7] transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                    </svg>
                  </div>
                  <input
                    type="text"
                    name="username"
                    placeholder="手机号/邮箱/用户名"
                    value={formData.username}
                    onChange={handleInputChange}
                    className="w-full pl-11 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A855F7]/50 focus:border-[#A855F7]/50 transition-all text-gray-100 placeholder-gray-500"
                    required
                  />
                </div>
                <div className="relative group">
                  <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    <svg className="h-5 w-5 text-gray-500 group-focus-within:text-[#A855F7] transition-colors" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                    </svg>
                  </div>
                  <input
                    type="password"
                    name="password"
                    placeholder="密码"
                    value={formData.password}
                    onChange={handleInputChange}
                    className="w-full pl-11 pr-4 py-3 bg-white/5 border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A855F7]/50 focus:border-[#A855F7]/50 transition-all text-gray-100 placeholder-gray-500"
                    required
                  />
                </div>
              </>
            )}
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isLoading}
            className="w-full mt-6 px-4 py-3.5 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-xl hover:from-[#7C3AED] hover:to-[#DB2777] transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed font-medium text-base shadow-lg shadow-purple-500/30 hover:shadow-xl hover:shadow-purple-500/40 transform hover:-translate-y-0.5 active:translate-y-0"
          >
            {isLoading ? (
              <span className="flex items-center justify-center space-x-2">
                <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                <span>登录中...</span>
              </span>
            ) : (
              activeTab === 'sms' ? '登录/注册' : '登录'
            )}
          </button>

          {/* Footer Text */}
          <p className="text-center text-sm text-gray-500 mt-6">
            登录即表示同意
            <a href="#" className="text-[#A855F7] hover:text-[#EC4899] hover:underline ml-1 transition-colors">用户协议</a>
            和
            <a href="#" className="text-[#A855F7] hover:text-[#EC4899] hover:underline ml-1 transition-colors">隐私政策</a>
          </p>
        </form>
        </div>
      </div>
    </div>,
    document.body
  )
}
