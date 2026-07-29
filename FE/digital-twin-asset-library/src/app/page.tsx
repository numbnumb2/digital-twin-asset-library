'use client'

import { useState, useEffect } from 'react'
import dynamic from 'next/dynamic'
import { AssetManagement } from '@/components/AssetManagement'
import { SceneManagement } from '@/components/SceneManagement'
import { AIAssistant } from '@/components/AIAssistant'
import { LoginModal } from '@/components/LoginModal'
import { UserMenu } from '@/components/UserMenu'
import { CollapsibleTabBar } from '@/components/CollapsibleTabBar'
import { ModelManagement } from '@/components/ModelManagement'
import { AuthProvider, useAuth } from '@/context/AuthContext'
import { AssetProvider } from '@/context/AssetContext'
import { SceneProvider, useScene } from '@/context/SceneContext'

// 动态导入 SceneRunner，因为它包含 Three.js 代码
const SceneRunner = dynamic(
  () => import('@/components/SceneRunner').then(mod => mod.SceneRunner),
  { 
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <div className="text-6xl mb-4 animate-pulse">⚙️</div>
          <p className="text-gray-400">加载场景中...</p>
        </div>
      </div>
    )
  }
)

interface PageState {
  activePage: 'ai' | 'assets' | 'scene-mgmt' | 'scene-runner'
}

// SceneRunner 包装组件 - 获取当前场景并传递给 SceneRunner
function SceneRunnerWrapper({ onNavigateBack }: { onNavigateBack: () => void }) {
  const { currentScene, clearCurrentScene } = useScene()
  
  if (!currentScene) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="text-center">
          <div className="text-6xl mb-4">🏭</div>
          <p className="text-gray-400 mb-4">未选择场景</p>
          <p className="text-gray-500 text-sm">请从场景管理中选择一个场景进入</p>
        </div>
      </div>
    )
  }

  return (
    <SceneRunner 
      scene={currentScene} 
      onExit={() => {
        clearCurrentScene()
        onNavigateBack()
      }} 
    />
  )
}

function HomeContent() {
  const [pageState, setPageState] = useState<PageState>({
    activePage: 'ai' // 修改：默认选中 AI 助手
  })
  const { setActivePageCallback } = useScene()
  
  // 设置页面切换回调
  useEffect(() => {
    setActivePageCallback((page: PageState['activePage']) => {
      setPageState({ activePage: page })
    })
  }, [setActivePageCallback])

  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false)
  const [showLoginSuccess, setShowLoginSuccess] = useState(false)
  const [showModelManagement, setShowModelManagement] = useState(false)
  const { isLoggedIn } = useAuth()

  const handleLoginSuccess = () => {
    setShowLoginSuccess(true)
    setTimeout(() => setShowLoginSuccess(false), 2000)
  }

  // 处理页面切换
  const handlePageChange = (page: PageState['activePage']) => {
    setPageState({ activePage: page })
  }

  // 导航回场景管理
  const handleNavigateBack = () => {
    setPageState({ activePage: 'scene-mgmt' })
  }

  const renderPage = () => {
    switch (pageState.activePage) {
      case 'assets':
        return <AssetManagement />
      case 'scene-mgmt':
        return <SceneManagement />
      case 'ai':
        return <AIAssistant />
      case 'scene-runner':
        return <SceneRunnerWrapper onNavigateBack={handleNavigateBack} />
      default:
        return <AIAssistant />
    }
  }

  const tabs = [
    { id: 'ai' as const, label: 'AI助手' },
    { id: 'assets' as const, label: '3D资产管理' },
    { id: 'scene-mgmt' as const, label: '场景管理' },
  ]

  return (
    <div className="h-screen overflow-y-auto bg-gradient-to-br from-[#0D0D0F] via-[#1A1A2E] to-[#0D0D0F]">
      {/* Login Success Notification */}
      {showLoginSuccess && (
        <div className="fixed top-4 left-1/2 transform -translate-x-1/2 flex items-center space-x-2 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white px-6 py-3 rounded-full shadow-lg z-50 animate-notification-in glass">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
          <span className="font-medium">登录成功！</span>
        </div>
      )}

      {/* Top Navigation Bar - 不再固定，随页面滚动消失 */}
      <nav className="bg-[#0D0D0F]/60 backdrop-blur-xl z-40 border-b border-[#A855F7]/10 shadow-sm">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex justify-between items-center h-16">
            {/* Logo */}
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-gradient-to-br from-[#8B5CF6] to-[#EC4899] rounded-lg flex items-center justify-center">
                <svg className="w-4 h-4 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
              </div>
              <span className="text-white font-medium">Digital Twin</span>
              <span className="px-2 py-0.5 bg-[#A855F7]/20 text-[#A855F7] text-xs rounded-full">订阅</span>
            </div>

            {/* Right Actions */}
            <div className="flex items-center gap-3">
              <button
                onClick={() => setShowModelManagement(true)}
                className="flex items-center gap-2 px-3 py-1.5 bg-white/5 hover:bg-white/10 rounded-lg text-gray-300 hover:text-white text-sm transition-all border border-white/10"
              >
                <span>⚙️</span>
                <span>管理模型</span>
              </button>
              
              {isLoggedIn ? (
                <UserMenu />
              ) : (
                <>
                  <LoginModal
                    isOpen={isLoginModalOpen}
                    onClose={() => {
                      setIsLoginModalOpen(false)
                      const user = localStorage.getItem('user')
                      if (user && !showLoginSuccess) {
                        handleLoginSuccess()
                      }
                    }}
                  />
                  <button
                    onClick={() => setIsLoginModalOpen(true)}
                    className="px-4 py-1.5 bg-white/10 hover:bg-white/20 rounded-full text-white text-sm transition-all"
                  >
                    登录
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* 功能切换Tab栏 - 使用 sticky 粘在顶部，收缩但不消失 */}
      <CollapsibleTabBar
        tabs={tabs}
        activeTab={pageState.activePage}
        onTabChange={(tabId) => setPageState({ activePage: tabId as PageState['activePage'] })}
        scrollThreshold={200}
      />
      
      {/* Page Content - 填充剩余空间 */}
      <div className="min-h-[calc(100vh-200px)]">
        {renderPage()}
      </div>

      {/* 模型管理配置抽屉 */}
      <ModelManagement 
        isOpen={showModelManagement} 
        onClose={() => setShowModelManagement(false)} 
      />

    </div>
  )
}

export default function Home() {
  return (
    <AuthProvider>
      <AssetProvider>
        <SceneProvider>
          <HomeContent />
        </SceneProvider>
      </AssetProvider>
    </AuthProvider>
  )
}
