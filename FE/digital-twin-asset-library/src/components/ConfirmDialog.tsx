'use client'

import { useEffect, useCallback } from 'react'

interface ConfirmDialogProps {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  message: string
  confirmText?: string
  cancelText?: string
  variant?: 'danger' | 'warning' | 'info'
}

export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  confirmText = '确认',
  cancelText = '取消',
  variant = 'danger'
}: ConfirmDialogProps) {
  // 键盘快捷键支持
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose()
    } else if (e.key === 'Enter') {
      onConfirm()
    }
  }, [onClose, onConfirm])

  useEffect(() => {
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      // 阻止背景滚动
      document.body.style.overflow = 'hidden'
    }

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = 'unset'
    }
  }, [isOpen, handleKeyDown])

  if (!isOpen) return null

  const variantStyles = {
    danger: {
      icon: '⚠️',
      iconBg: 'bg-red-500/20',
      iconText: 'text-red-400',
      confirmBtn: 'bg-red-500 hover:bg-red-600'
    },
    warning: {
      icon: '⚡',
      iconBg: 'bg-yellow-500/20',
      iconText: 'text-yellow-400',
      confirmBtn: 'bg-yellow-500 hover:bg-yellow-600'
    },
    info: {
      icon: 'ℹ️',
      iconBg: 'bg-blue-500/20',
      iconText: 'text-blue-400',
      confirmBtn: 'bg-blue-500 hover:bg-blue-600'
    }
  }

  const styles = variantStyles[variant]

  return (
    <>
      {/* 遮罩层 */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 animate-fade-in"
        onClick={onClose}
      />

      {/* 对话框 */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          className="bg-[#1A1A2E]/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl w-full max-w-md animate-scale-in"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-labelledby="dialog-title"
          aria-describedby="dialog-description"
        >
          {/* Header */}
          <div className="p-6 border-b border-white/10">
            <div className="flex items-start gap-4">
              <div className={`w-12 h-12 rounded-xl ${styles.iconBg} flex items-center justify-center shrink-0`}>
                <span className="text-2xl">{styles.icon}</span>
              </div>
              <div className="flex-1">
                <h3 id="dialog-title" className="text-lg font-semibold text-white mb-2">
                  {title}
                </h3>
                <p id="dialog-description" className="text-sm text-gray-400">
                  {message}
                </p>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="p-6 flex items-center justify-end gap-3">
            <button
              onClick={onClose}
              className="px-5 py-2.5 bg-white/5 border border-white/10 rounded-xl text-gray-300 hover:bg-white/10 hover:text-white transition-all active:scale-95"
              aria-label="取消操作"
            >
              {cancelText}
            </button>
            <button
              onClick={() => {
                onConfirm()
                onClose()
              }}
              className={`px-5 py-2.5 ${styles.confirmBtn} text-white rounded-xl transition-all shadow-lg active:scale-95`}
              aria-label={confirmText}
            >
              {confirmText}
            </button>
          </div>
        </div>
      </div>

      <style jsx>{`
        @keyframes fade-in {
          from {
            opacity: 0;
          }
          to {
            opacity: 1;
          }
        }
        
        @keyframes scale-in {
          from {
            opacity: 0;
            transform: scale(0.95);
          }
          to {
            opacity: 1;
            transform: scale(1);
          }
        }
        
        .animate-fade-in {
          animation: fade-in 0.2s ease-out;
        }
        
        .animate-scale-in {
          animation: scale-in 0.2s ease-out;
        }
      `}</style>
    </>
  )
}
