'use client'

import { useState } from 'react'
import { ApiManager } from './ApiManager'
import { SkillsManager } from './SkillsManager'
import { DatabaseManager } from './DatabaseManager'
import { ToolsManager } from './ToolsManager'
import { ToastData } from '@/types/model-configs'

interface ModelManagementProps {
  isOpen: boolean
  onClose: () => void
}

type TabType = 'api' | 'skills' | 'database' | 'tools'

const tabs: { id: TabType; label: string; icon: string }[] = [
  { id: 'api', label: 'API 管理', icon: '🌐' },
  { id: 'skills', label: 'Skills管理', icon: '⚡' },
  { id: 'database', label: '数据库', icon: '🗄️' },
  { id: 'tools', label: 'Tools', icon: '🔧' }
]

export function ModelManagement({ isOpen, onClose }: ModelManagementProps) {
  const [activeTab, setActiveTab] = useState<TabType>('api')
  const [toast, setToast] = useState<ToastData | null>(null)

  const handleToast = (newToast: ToastData) => {
    setToast(newToast)
    setTimeout(() => setToast(null), 3000)
  }

  if (!isOpen) return null

  return (
    <>
      {/* 遮罩层 */}
      <div 
        className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[60] transition-opacity duration-300"
        onClick={onClose}
      />

      {/* 抽屉主体 */}
      <div className={`fixed right-0 top-0 bottom-0 w-[480px] bg-[#1A1A2E]/95 backdrop-blur-xl border-l border-white/10 shadow-2xl z-[70] transform transition-transform duration-300 ${
        isOpen ? 'translate-x-0' : 'translate-x-full'
      }`}>
        {/* 头部 */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 className="text-xl font-semibold text-white flex items-center gap-2">
            <span className="text-2xl">⚙️</span>
            模型配置管理
          </h2>
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-white/10 transition-colors text-gray-400 hover:text-white"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Tab 导航 */}
        <div className="flex items-center gap-1 px-6 py-3 border-b border-white/10 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all whitespace-nowrap ${
                activeTab === tab.id
                  ? 'bg-gradient-to-r from-[#A855F7] to-[#EC4899] text-white shadow-lg'
                  : 'bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white'
              }`}
            >
              <span>{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </div>

        {/* 内容区域 */}
        <div className="flex-1 overflow-y-auto px-6 py-4" style={{ maxHeight: 'calc(100vh - 200px)' }}>
          {activeTab === 'api' && <ApiManager onToast={handleToast} />}
          {activeTab === 'skills' && <SkillsManager onToast={handleToast} />}
          {activeTab === 'database' && <DatabaseManager onToast={handleToast} />}
          {activeTab === 'tools' && <ToolsManager onToast={handleToast} />}
        </div>


      </div>

      {/* Toast 通知 */}
      {toast && (
        <div className={`fixed top-4 right-4 z-[80] flex items-center space-x-3 px-5 py-3 rounded-xl shadow-glow animate-notification-in backdrop-blur-xl ${
          toast.type === 'success' 
            ? 'bg-gradient-to-r from-[#059669] to-[#10b981] border border-green-400/30' 
            : toast.type === 'error'
            ? 'bg-gradient-to-r from-[#dc2626] to-[#ef4444] border border-red-400/30'
            : 'bg-gradient-to-r from-[#A855F7] to-[#8B5CF6] border border-[#A855F7]/30'
        } text-white`}>
          {toast.type === 'success' && (
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
            </svg>
          )}
          {toast.type === 'error' && (
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          )}
          {toast.type === 'info' && (
            <svg className="w-5 h-5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          )}
          <span className="font-medium">{toast.message}</span>
          <button onClick={() => setToast(null)} className="ml-2 p-1 hover:bg-white/20 rounded-lg transition-colors">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      <style jsx global>{`
        @keyframes notification-in {
          from {
            opacity: 0;
            transform: translateX(100%);
          }
          to {
            opacity: 1;
            transform: translateX(0);
          }
        }
        .animate-notification-in {
          animation: notification-in 0.3s ease-out;
        }
      `}</style>
    </>
  )
}
