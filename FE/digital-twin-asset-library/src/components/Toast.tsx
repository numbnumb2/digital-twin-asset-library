'use client'

import { useEffect, useState } from 'react'

export interface ToastData {
  id: string
  type: 'success' | 'error' | 'warning' | 'info'
  title: string
  message?: string
  duration?: number
}

// 简单的 Toast 组件（用于 AssetManagement）
interface SimpleToastProps {
  message: string
  type: 'success' | 'error'
  onClose: () => void
}

export function Toast({ message, type, onClose }: SimpleToastProps) {
  useEffect(() => {
    const timer = setTimeout(onClose, 3000)
    return () => clearTimeout(timer)
  }, [onClose])

  const bgClass = type === 'success' ? 'bg-green-500/20 border-green-500/30' : 'bg-red-500/20 border-red-500/30'
  const textClass = type === 'success' ? 'text-green-400' : 'text-red-400'
  const icon = type === 'success' ? '✓' : '✕'

  return (
    <div className={`fixed top-4 right-4 z-[100] flex items-center gap-3 px-4 py-3 rounded-xl border backdrop-blur-sm shadow-2xl animate-slide-in ${bgClass}`}>
      <span className={`text-lg font-bold ${textClass}`}>{icon}</span>
      <p className="text-sm text-white">{message}</p>
      <button onClick={onClose} className="text-gray-400 hover:text-white transition-colors">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
      <style jsx>{`
        @keyframes slide-in {
          from {
            opacity: 0;
            transform: translateX(100%);
          }
          to {
            opacity: 1;
            transform: translateX(0);
          }
        }
        .animate-slide-in {
          animation: slide-in 0.3s ease-out;
        }
      `}</style>
    </div>
  )
}

// 复杂的 Toast 系统组件
interface ToastProps {
  toast: ToastData
  onRemove: (id: string) => void
}

function ToastItem({ toast, onRemove }: ToastProps) {
  const [isVisible, setIsVisible] = useState(false)
  const [isLeaving, setIsLeaving] = useState(false)

  useEffect(() => {
    // 入场动画
    setTimeout(() => setIsVisible(true), 10)

    // 自动关闭
    const timer = setTimeout(() => {
      setIsLeaving(true)
      setTimeout(() => onRemove(toast.id), 300)
    }, toast.duration || 3000)

    return () => clearTimeout(timer)
  }, [toast.id, toast.duration, onRemove])

  const icons = {
    success: '✓',
    error: '✕',
    warning: '⚠',
    info: 'ℹ'
  }

  const styles = {
    success: {
      bg: 'bg-green-500/20',
      border: 'border-green-500/30',
      icon: 'bg-green-500/30 text-green-400'
    },
    error: {
      bg: 'bg-red-500/20',
      border: 'border-red-500/30',
      icon: 'bg-red-500/30 text-red-400'
    },
    warning: {
      bg: 'bg-yellow-500/20',
      border: 'border-yellow-500/30',
      icon: 'bg-yellow-500/30 text-yellow-400'
    },
    info: {
      bg: 'bg-blue-500/20',
      border: 'border-blue-500/30',
      icon: 'bg-blue-500/30 text-blue-400'
    }
  }

  const style = styles[toast.type]

  return (
    <div
      className={`
        flex items-start gap-3 p-4 rounded-xl border backdrop-blur-sm shadow-2xl
        ${style.bg} ${style.border}
        transition-all duration-300
        ${isVisible && !isLeaving ? 'opacity-100 translate-x-0' : 'opacity-0 translate-x-4'}
      `}
      role="alert"
      aria-live="polite"
    >
      {/* 图标 */}
      <div className={`w-8 h-8 rounded-lg ${style.icon} flex items-center justify-center text-lg font-bold shrink-0`}>
        {icons[toast.type]}
      </div>

      {/* 内容 */}
      <div className="flex-1 min-w-0">
        <h4 className="text-sm font-semibold text-white mb-1">{toast.title}</h4>
        {toast.message && (
          <p className="text-xs text-gray-400">{toast.message}</p>
        )}
      </div>

      {/* 关闭按钮 */}
      <button
        onClick={() => {
          setIsLeaving(true)
          setTimeout(() => onRemove(toast.id), 300)
        }}
        className="p-1 hover:bg-white/10 rounded-lg transition-colors shrink-0"
        aria-label="关闭通知"
      >
        <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  )
}

interface ToastContainerProps {
  toasts: ToastData[]
  onRemove: (id: string) => void
}

export function ToastContainer({ toasts, onRemove }: ToastContainerProps) {
  return (
    <div className="fixed top-4 right-4 z-[100] space-y-3 min-w-[320px] max-w-md">
      {toasts.map(toast => (
        <ToastItem key={toast.id} toast={toast} onRemove={onRemove} />
      ))}
    </div>
  )
}

// Toast Hook
import { useCallback } from 'react'

export function useToast() {
  const [toasts, setToasts] = useState<ToastData[]>([])

  const addToast = useCallback((toast: Omit<ToastData, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
    setToasts(prev => [...prev, { ...toast, id }])
  }, [])

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  const success = useCallback((title: string, message?: string) => {
    addToast({ type: 'success', title, message })
  }, [addToast])

  const error = useCallback((title: string, message?: string) => {
    addToast({ type: 'error', title, message })
  }, [addToast])

  const warning = useCallback((title: string, message?: string) => {
    addToast({ type: 'warning', title, message })
  }, [addToast])

  const info = useCallback((title: string, message?: string) => {
    addToast({ type: 'info', title, message })
  }, [addToast])

  return {
    toasts,
    addToast,
    removeToast,
    success,
    error,
    warning,
    info,
    ToastContainer: () => <ToastContainer toasts={toasts} onRemove={removeToast} />
  }
}
