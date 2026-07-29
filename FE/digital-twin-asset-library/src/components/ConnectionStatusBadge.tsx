'use client'

import { ConnectionStatus } from '@/types/model-configs'

interface ConnectionStatusBadgeProps {
  status: ConnectionStatus
  errorMessage?: string
  lastCheckedAt?: string
}

export function ConnectionStatusBadge({ status, errorMessage, lastCheckedAt }: ConnectionStatusBadgeProps) {
  const statusConfig = {
    connected: {
      icon: (
        <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
        </svg>
      ),
      label: '已连接',
      bgColor: 'bg-green-500/20',
      textColor: 'text-green-400',
      borderColor: 'border-green-500/30',
      dotColor: 'bg-green-400'
    },
    disconnected: {
      icon: (
        <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
        </svg>
      ),
      label: '未连接',
      bgColor: 'bg-gray-500/20',
      textColor: 'text-gray-400',
      borderColor: 'border-gray-500/30',
      dotColor: 'bg-gray-400'
    },
    error: {
      icon: (
        <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
        </svg>
      ),
      label: '连接错误',
      bgColor: 'bg-red-500/20',
      textColor: 'text-red-400',
      borderColor: 'border-red-500/30',
      dotColor: 'bg-red-400'
    },
    unknown: {
      icon: (
        <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-8-3a1 1 0 00-.867.5 1 1 0 11-1.731-1A3 3 0 0113 8a3.001 3.001 0 01-2 2.83V11a1 1 0 11-2 0v-1a1 1 0 011-1 1 1 0 100-2zm0 8a1 1 0 100-2 1 1 0 000 2z" clipRule="evenodd" />
        </svg>
      ),
      label: '未知',
      bgColor: 'bg-yellow-500/20',
      textColor: 'text-yellow-400',
      borderColor: 'border-yellow-500/30',
      dotColor: 'bg-yellow-400'
    }
  }

  const config = statusConfig[status]

  return (
    <div className="group relative">
      <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full ${config.bgColor} border ${config.borderColor} ${config.textColor}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${config.dotColor} ${status === 'connected' ? 'animate-pulse' : ''}`} />
        <span className="text-xs font-medium">{config.label}</span>
      </div>
      
      {/* 错误信息 Tooltip */}
      {status === 'error' && errorMessage && (
        <div className="absolute bottom-full left-0 mb-2 w-64 p-3 bg-[#1A1A2E] border border-white/10 rounded-lg shadow-xl opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
          <p className="text-xs text-red-400 font-medium mb-1">错误详情:</p>
          <p className="text-xs text-gray-300">{errorMessage}</p>
          {lastCheckedAt && (
            <p className="text-xs text-gray-500 mt-2">
              最后检查: {new Date(lastCheckedAt).toLocaleString('zh-CN')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
