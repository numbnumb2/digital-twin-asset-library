'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { aiService, Model3DGenerationResult } from '@/services/aiService'
import { ScenePreview } from './ScenePreview'
import { useAssets } from '@/context/AssetContext'
import { IndustrialSceneGallery } from './IndustrialSceneGallery'
import { IndustrialScene, QuickAction } from '@/data/mockScenes'

import { useScene } from '@/context/SceneContext'

interface Message {
  id: number
  type: 'user' | 'ai'
  content: string
  timestamp: Date
  modelResult?: Model3DGenerationResult
}

type GenerationMode = 'text-to-3d' | 'image-to-3d' | 'scene-design' | 'code-gen'

// 模式配置 - 包含详细信息
const modeConfig = {
  'text-to-3d': {
    icon: '✏️',
    label: 'Text to 3D',
    description: '通过文本描述生成3D模型',
    placeholder: '描述您想要生成的3D模型，例如：一个红色的工业机器人手臂...'
  },
  'image-to-3d': {
    icon: '🖼️',
    label: 'Image to 3D',
    description: '通过图片生成3D模型',
    placeholder: '上传图片或粘贴图片链接来生成3D模型...'
  },
  'scene-design': {
    icon: '🏭',
    label: 'Scene Design',
    description: '设计和生成工业场景',
    placeholder: '描述您想要的工业场景，例如：一个智能仓储车间，包含传送带和货架...'
  },
  'code-gen': {
    icon: '💻',
    label: 'Code Gen',
    description: '生成控制代码和脚本',
    placeholder: '描述您需要的功能代码，例如：AGV小车自动导航避障代码...'
  }
}

export function AIAssistant() {
  const { addAsset } = useAssets()
  const { setCurrentScene, navigateToScene } = useScene()
  const [mounted, setMounted] = useState(false)
  const [messages, setMessages] = useState<Message[]>([])
  const [inputValue, setInputValue] = useState('')
  const [generationMode, setGenerationMode] = useState<GenerationMode>('text-to-3d')
  const [showPreview, setShowPreview] = useState(false)
  const [showChat, setShowChat] = useState(false)

  // 抽屉拖拽相关状态
  const [drawerWidth, setDrawerWidth] = useState(400) // 初始宽度400px
  const [isDragging, setIsDragging] = useState(false)
  const drawerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setMounted(true)
  }, [])

  const [isLoading, setIsLoading] = useState(false)
  const [isThinking, setIsThinking] = useState(false) // 思考中状态
  const [streamingContent, setStreamingContent] = useState('') // 流式内容缓存
  const [taskProgress, setTaskProgress] = useState<{ status: string; progress: number; message: string } | null>(null) // 新增：任务进度
  const [currentModelUrl, setCurrentModelUrl] = useState<string | undefined>()
  const [currentMetadata, setCurrentMetadata] = useState<{vertices?: number; triangles?: number; objects?: number}>()
  const [currentSceneName, setCurrentSceneName] = useState('场景预览')
  const chatEndRef = useRef<HTMLDivElement>(null)

  // 抽屉拖拽逻辑
  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDragging) return
    const newWidth = window.innerWidth - e.clientX
    const minWidth = 320
    const maxWidth = 600
    if (newWidth >= minWidth && newWidth <= maxWidth) {
      setDrawerWidth(newWidth)
    }
  }, [isDragging])

  const handleMouseUp = useCallback(() => {
    setIsDragging(false)
  }, [])

  useEffect(() => {
    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove)
      document.addEventListener('mouseup', handleMouseUp)
      document.body.style.cursor = 'ew-resize'
      document.body.style.userSelect = 'none'
    }
    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
  }, [isDragging, handleMouseMove, handleMouseUp])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading])

  const handleGenerate = async () => {
    if (!inputValue.trim() || isLoading) return

    const userMessage: Message = {
      id: messages.length + 1,
      type: 'user',
      content: inputValue,
      timestamp: new Date()
    }

    setMessages(prev => [...prev, userMessage])
    setInputValue('')
    setIsLoading(true)

    try {
      // 如果不是生成模式，走流式对话
      if (generationMode !== 'text-to-3d' && generationMode !== 'image-to-3d') {
        setIsThinking(true)
        setStreamingContent('')
        setShowChat(true)

        const fullReply = await aiService.chatStream(
          inputValue,
          messages.map(m => m.content),
          (chunk) => {
            setIsThinking(false)
            setStreamingContent(prev => prev + chunk)
          }
        )

        const aiResponse: Message = {
          id: messages.length + 2,
          type: 'ai',
          content: fullReply,
          timestamp: new Date()
        }

        setMessages(prev => [...prev, aiResponse])
        setStreamingContent('')
        return
      }

      // 3D 生成逻辑 - 轮询机制改造
      const lowerMessage = inputValue.toLowerCase()
      const generateParams = {
        description: inputValue,
        assetType: lowerMessage.includes('机器人') ? '机器人' :
                  lowerMessage.includes('传送带') ? '传送带' :
                  lowerMessage.includes('agv') || lowerMessage.includes('小车') ? 'AGV小车' :
                  lowerMessage.includes('货架') ? '货架' :
                  lowerMessage.includes('车间') || lowerMessage.includes('工厂') ? '车间' :
                  lowerMessage.includes('仓储') || lowerMessage.includes('仓库') ? '仓库' : '工业设备'
      }

      const taskResponse = await aiService.generate3DModel(generateParams)
      
      if (!taskResponse.success) {
        throw new Error(taskResponse.error || '任务提交失败')
      }

      setShowChat(true)
      const taskId = taskResponse.taskId
      
      // 开始轮询
      let attempts = 0
      const maxAttempts = 50
      
      const poll = async () => {
        try {
          const statusResponse = await aiService.checkTaskStatus(taskId)
          setTaskProgress({
            status: statusResponse.status,
            progress: statusResponse.progress,
            message: statusResponse.message
          })

          if (statusResponse.status === 'completed' && statusResponse.result) {
            const modelData = statusResponse.result
            setCurrentModelUrl(modelData.url)
            setCurrentMetadata({
              vertices: modelData.metadata?.vertices,
              triangles: modelData.metadata?.triangles,
              objects: 1
            })
            setCurrentSceneName(generateParams.assetType)
            setShowPreview(true)

            const aiResponse: Message = {
              id: messages.length + 2,
              type: 'ai',
              content: `✅ 3D模型生成成功！\n\n您可以：\n• 🖱️ 拖动旋转查看\n• 🔍 滚轮缩放\n• 💾 保存到资产库`,
              timestamp: new Date(),
              modelResult: { success: true, modelData }
            }
            setMessages(prev => [...prev, aiResponse])
            setIsLoading(false)
            setTaskProgress(null)
            return
          }

          if (statusResponse.status === 'failed') {
            throw new Error(statusResponse.error || '生成任务失败')
          }

          attempts++
          if (attempts >= maxAttempts) {
            throw new Error('生成超时，请稍后再试')
          }

          // 继续轮询
          setTimeout(poll, 3000)
        } catch (error: any) {
          const errorResponse: Message = {
            id: messages.length + 2,
            type: 'ai',
            content: `❌ 生成失败：${error.message || '未知错误'}`,
            timestamp: new Date()
          }
          setMessages(prev => [...prev, errorResponse])
          setIsLoading(false)
          setTaskProgress(null)
        }
      }

      // 启动轮询
      poll()
    } catch (error: any) {
      const errorResponse: Message = {
        id: messages.length + 2,
        type: 'ai',
        content: '抱歉，生成过程中遇到问题，请稍后再试。',
        timestamp: new Date()
      }
      setMessages(prev => [...prev, errorResponse])
    } finally {
      setIsLoading(false)
    }
  }

  const handleSaveAsset = async (modelResult: Model3DGenerationResult) => {
    if (!modelResult.modelData) return

    try {
      const [jsCodeResult, csharpCodeResult] = await Promise.all([
        aiService.generateCode({
          assetName: '生成的3D资产',
          codeType: 'javascript',
          functionality: ['move', 'rotate']
        }),
        aiService.generateCode({
          assetName: '生成的3D资产',
          codeType: 'csharp',
          functionality: ['move', 'rotate']
        })
      ])

      const newAsset = {
        id: `asset-${Date.now()}`,
        name: 'AI生成的3D模型',
        description: '通过AI助手生成的3D资产',
        thumbnail: '🏭',
        deviceType: 'robot',
        sceneType: 'manufacturing',
        modelUrl: modelResult.modelData.url,
        modelFile: modelResult.modelData.url?.split('/').pop() || 'model.glb',
        code: jsCodeResult.success ? jsCodeResult.code : undefined,
        csharpCode: csharpCodeResult.success ? csharpCodeResult.code : undefined,
        createdAt: new Date(),
        tags: ['AI生成']
      }

      addAsset(newAsset as any)

      const successMessage: Message = {
        id: messages.length + 3,
        type: 'ai',
        content: '✅ 资产已保存到资产库！',
        timestamp: new Date()
      }
      setMessages(prev => [...prev, successMessage])
    } catch (error) {
      const errorMessage: Message = {
        id: messages.length + 3,
        type: 'ai',
        content: '❌ 保存失败，请稍后重试。',
        timestamp: new Date()
      }
      setMessages(prev => [...prev, errorMessage])
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleGenerate()
    }
  }

  const handleResetView = () => {
    window.dispatchEvent(new CustomEvent('resetCamera'))
  }

  const generationModes = [
    { id: 'text-to-3d' as const, icon: '✏️', label: 'Text to 3D' },
    { id: 'image-to-3d' as const, icon: '🖼️', label: 'Image to 3D' },
    { id: 'scene-design' as const, icon: '🏭', label: 'Scene Design' },
    { id: 'code-gen' as const, icon: '💻', label: 'Code Gen' },
  ]

  // 获取当前模式的placeholder
  const currentPlaceholder = modeConfig[generationMode].placeholder

  if (!mounted) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-3 border-[#A855F7]/30 rounded-full animate-spin border-t-[#A855F7]"></div>
          <p className="text-gray-400 text-sm">加载中...</p>
        </div>
      </div>
    )
  }

  // 处理场景点击
  const handleSceneClick = (scene: IndustrialScene) => {
    console.log('场景详情:', scene)
    setCurrentScene(scene)
    navigateToScene(scene.id, 'scene-runner')
  }

  // 处理快速操作点击
  const handleQuickAction = (action: QuickAction) => {
    console.log('快速操作:', action)
  }

  return (
    <div className="h-full relative overflow-y-auto custom-scrollbar">
      {/* 背景光晕效果 */}
      <div className="sticky top-0 h-0 overflow-visible pointer-events-none z-0">
        <div className="absolute top-32 left-1/2 -translate-x-1/2 w-[600px] h-[400px] bg-[#A855F7]/10 rounded-full blur-[120px]"></div>
      </div>

      {/* 主内容容器 */}
      <div className="relative z-10 w-full px-4 py-6 animate-fade-in">
        {!showChat ? (
          /* 主页模式 */
          <div className="flex flex-col items-center">
            {/* 大标题 - 渐变发光效果 */}
            <div className="relative mb-2">
              {/* 发光背景 */}
              <div className="absolute inset-0 bg-gradient-to-r from-[#A855F7]/30 via-[#EC4899]/30 to-[#A855F7]/30 blur-3xl scale-150"></div>
              <h1 className="relative text-[80px] font-bold tracking-tight" style={{ fontFamily: 'system-ui' }}>
                <span className="bg-gradient-to-r from-white via-[#A855F7] to-[#EC4899] bg-clip-text text-transparent">
                  Digital Twin
                </span>
              </h1>
            </div>
            <div className="flex items-center gap-2 mb-3">
              <span className="text-gray-300 text-sm font-medium">Gen-2 AI</span>
              <span className="px-2 py-0.5 bg-gradient-to-r from-[#A855F7]/30 to-[#EC4899]/30 text-white text-xs rounded-full border border-[#A855F7]/30">v2.0</span>
            </div>
            <p className="text-gray-400 text-sm mb-8 text-center max-w-md">
              AI驱动的工业数字孪生资产生成平台
            </p>

            {/* 主功能卡片 - 无边框设计，与背景融合 */}
            <div className="w-full max-w-xl relative mb-8">
            {/* 卡片顶部标签行 */}
            <div className="flex items-center justify-end mb-3">
              {/* 右侧预览开关 */}
              <button
                onClick={() => setShowPreview(!showPreview)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs transition-all ${
                  showPreview 
                    ? 'bg-gradient-to-r from-[#8B5CF6]/20 to-[#EC4899]/20 text-white border border-[#A855F7]/50' 
                    : 'bg-white/5 text-gray-400 hover:text-white border border-white/10'
                }`}
              >
                <span>预览</span>
                <span className={`w-1.5 h-1.5 rounded-full ${currentModelUrl ? 'bg-[#EC4899]' : 'bg-gray-600'}`}></span>
              </button>
            </div>

              {/* 输入区域：图标 + 文本框 */}
              <div className="flex gap-4 items-stretch">
                {/* 左侧模式选择图标 - 带Tooltip */}
                <div className="flex flex-col gap-2">
                  {generationModes.map((mode) => (
                    <div key={mode.id} className="relative group flex-1">
                      <button
                        onClick={() => setGenerationMode(mode.id)}
                        className={`w-11 h-11 rounded-xl flex items-center justify-center text-lg transition-all duration-300 ${
                          generationMode === mode.id
                            ? 'bg-gradient-to-br from-[#A855F7]/50 to-[#EC4899]/50 border-2 border-[#A855F7]/70 shadow-lg shadow-purple-500/30 scale-110'
                            : 'bg-white/5 border border-white/10 hover:bg-white/10 hover:border-white/20 hover:scale-105'
                        }`}
                      >
                        <span className="drop-shadow-sm">{mode.icon}</span>
                      </button>
                      
                      {/* Tooltip - 显示在右侧 */}
                      <div className="absolute left-full ml-3 top-1/2 -translate-y-1/2 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-200 z-50 pointer-events-none">
                        <div className="bg-[#1A1A2E]/95 backdrop-blur-xl border border-white/20 rounded-lg px-3 py-2 shadow-2xl whitespace-nowrap">
                          <div className="text-sm font-medium text-white mb-0.5">{modeConfig[mode.id].label}</div>
                          <div className="text-xs text-gray-400">{modeConfig[mode.id].description}</div>
                        </div>
                        {/* 小三角箭头 */}
                        <div className="absolute right-full top-1/2 -translate-y-1/2 translate-x-1">
                          <div className="w-0 h-0 border-t-[6px] border-t-transparent border-r-[6px] border-r-white/20 border-b-[6px] border-b-transparent"></div>
                          <div className="absolute right-0 top-1/2 -translate-y-1/2 -translate-x-0.5 w-0 h-0 border-t-[5px] border-t-transparent border-r-[5px] border-r-[#1A1A2E] border-b-[5px] border-b-transparent"></div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* 文本输入区 - 自动拉伸与图标区等高 */}
                <div className="flex-1 relative group flex flex-col">
                  {/* 渐变发光边框 */}
                  <div className="absolute -inset-0.5 bg-gradient-to-r from-[#A855F7] via-[#EC4899] to-[#A855F7] rounded-xl opacity-0 group-hover:opacity-60 group-focus-within:opacity-80 blur-sm transition-opacity duration-300"></div>
                  
                  {/* 输入框 */}
                  <textarea
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    onKeyPress={handleKeyPress}
                    placeholder={currentPlaceholder}
                    className="relative w-full px-5 py-4 bg-[#0D0D0F]/90 border border-white/10 rounded-xl resize-none focus:outline-none focus:border-[#A855F7]/60 transition-all text-gray-100 placeholder-gray-500 text-sm leading-relaxed backdrop-blur-sm flex-1"
                  />
                  
                  {/* 动态模式提示 */}
                  <div className="absolute bottom-3 right-3 text-xs text-gray-600 flex items-center gap-1.5 pointer-events-none">
                    <span>{modeConfig[generationMode].icon}</span>
                    <span>{modeConfig[generationMode].label}</span>
                  </div>
                </div>
              </div>

              {/* 底部：生成按钮 */}
              <div className="mt-5 flex justify-center">
                <button
                  onClick={handleGenerate}
                  disabled={!inputValue.trim() || isLoading}
                  className="px-12 py-3 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-full hover:from-[#7C3AED] hover:to-[#DB2777] transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-purple-500/30 font-medium flex items-center gap-2 text-sm hover:shadow-xl hover:shadow-purple-500/40 hover:scale-105 active:scale-100"
                >
                  {isLoading ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      <span>生成中...</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                      </svg>
                      <span>生成</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* 分隔线 */}
            <div className="w-full max-w-5xl h-px bg-gradient-to-r from-transparent via-white/10 to-transparent mb-6"></div>

            {/* 工业场景模块 */}
            <div className="w-full max-w-5xl bg-[#0D0D0F]/40 backdrop-blur-sm rounded-2xl border border-white/5 p-5">
              <IndustrialSceneGallery 
                onSceneClick={handleSceneClick}
                onQuickAction={handleQuickAction}
              />
            </div>
          </div>
        ) : (
          /* 对话模式 */
          <div className="max-w-3xl mx-auto bg-[#1A1A2E]/60 backdrop-blur-xl border border-white/10 rounded-3xl p-5 shadow-2xl animate-fade-in">
            {/* 对话标题 */}
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowChat(false)}
                  className="w-8 h-8 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-center transition-all"
                >
                  <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <div className="w-8 h-8 bg-gradient-to-br from-[#A855F7] to-[#EC4899] rounded-lg flex items-center justify-center">
                  <span className="text-sm">🤖</span>
                </div>
                <div>
                  <h2 className="font-medium text-white text-sm">AI 对话</h2>
                </div>
              </div>
              <button
                onClick={() => setShowPreview(!showPreview)}
                className={`px-3 py-1.5 rounded-full text-xs transition-all ${
                  showPreview 
                    ? 'bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white' 
                    : 'bg-white/5 text-gray-400 hover:text-white border border-white/10'
                }`}
              >
                预览 {currentModelUrl && '•'}
              </button>
            </div>

            {/* 消息列表 */}
            <div className="max-h-[300px] overflow-y-auto space-y-3 pr-1">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex ${message.type === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[80%] rounded-2xl px-3 py-2 ${
                      message.type === 'user'
                        ? 'bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white'
                        : 'bg-white/5 border border-white/10 text-gray-100'
                    }`}
                  >
                    <p className="text-xs leading-relaxed whitespace-pre-line">{message.content}</p>
                    {message.modelResult && (
                      <button
                        onClick={() => handleSaveAsset(message.modelResult!)}
                        className="mt-2 w-full py-1.5 bg-white/20 rounded-lg text-xs hover:bg-white/30 transition-all"
                      >
                        💾 保存到资产库
                      </button>
                    )}
                  </div>
                </div>
              ))}
              
              {/* 正在生成的流式内容 */}
              {streamingContent && (
                <div className="flex justify-start animate-fade-in">
                  <div className="max-w-[80%] rounded-2xl px-3 py-2 bg-white/5 border border-white/10 text-gray-100 shadow-lg shadow-purple-500/5">
                    <p className="text-xs leading-relaxed whitespace-pre-line">
                      {streamingContent}
                      <span className="inline-block w-1.5 h-3.5 ml-1 bg-purple-500 animate-pulse align-middle"></span>
                    </p>
                  </div>
                </div>
              )}

              {isLoading && (
                <div className="flex justify-start">
                  <div className="bg-white/5 border border-white/10 rounded-2xl px-4 py-3 min-w-[240px] shadow-xl shadow-purple-500/5">
                    <div className="flex flex-col gap-3">
                      {/* 标题与状态 */}
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-2 h-2 bg-purple-500 rounded-full animate-pulse"></div>
                          <span className="text-xs font-medium text-purple-300">
                            {taskProgress ? taskProgress.message : (isThinking ? '正在思考中...' : '正在提交任务...')}
                          </span>
                        </div>
                        {taskProgress && (
                          <span className="text-[10px] font-mono text-gray-500">{taskProgress.progress}%</span>
                        )}
                      </div>

                      {/* 进度条 */}
                      <div className="w-full h-1.5 bg-white/5 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-gradient-to-r from-purple-500 to-pink-500 transition-all duration-500 ease-out shadow-[0_0_8px_rgba(168,85,247,0.5)]"
                          style={{ width: `${taskProgress ? taskProgress.progress : (isThinking ? 10 : 5)}%` }}
                        ></div>
                      </div>

                      {/* 动画点 */}
                      {!taskProgress && (
                        <div className="flex gap-1 justify-center">
                          <div className="w-1 h-1 bg-purple-500/40 rounded-full animate-bounce"></div>
                          <div className="w-1 h-1 bg-purple-500/40 rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
                          <div className="w-1 h-1 bg-purple-500/40 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* 输入框 */}
            <div className="mt-4 flex gap-2">
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyPress={handleKeyPress}
                placeholder="继续对话..."
                className="flex-1 px-3 py-2 bg-white/5 border border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#A855F7]/50 text-gray-100 placeholder-gray-500 text-sm"
              />
              <button
                onClick={handleGenerate}
                disabled={!inputValue.trim() || isLoading}
                className="px-4 py-2 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-xl hover:from-[#7C3AED] hover:to-[#DB2777] transition-all disabled:opacity-50 text-sm font-medium"
              >
                发送
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 右侧抽屉 - 场景预览（可拖拽调整宽度）- 固定定位 */}
      <div
        ref={drawerRef}
        style={{ width: drawerWidth }}
        className={`fixed right-0 top-0 bottom-0 z-50 transition-transform duration-300 ease-out ${
          showPreview ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        {/* 拖拽手柄 */}
        <div
          onMouseDown={handleMouseDown}
          className={`absolute left-0 top-0 bottom-0 cursor-ew-resize group z-10 transition-all duration-200 ${
            isDragging ? 'w-2' : 'w-1.5'
          }`}
        >
          <div className={`absolute left-0 top-0 bottom-0 w-full rounded-r-full transition-all duration-200 ${
            isDragging
              ? 'bg-gradient-to-b from-transparent via-[#EC4899]/60 to-transparent'
              : 'bg-gradient-to-b from-transparent via-[#A855F7]/40 to-transparent opacity-50 group-hover:opacity-100'
          }`}></div>
          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-12 bg-white/30 rounded-r-full opacity-0 group-hover:opacity-100 transition-opacity"></div>
        </div>
        
        <div className="h-full bg-[#1A1A2E]/95 backdrop-blur-xl border-l border-white/10 shadow-2xl overflow-hidden">
          <ScenePreview
            modelUrl={currentModelUrl}
            isGenerating={isLoading}
            sceneName={currentSceneName}
            metadata={currentMetadata}
            onResetView={handleResetView}
          />
        </div>
      </div>

      {/* 遮罩层 - 固定定位 */}
      {showPreview && (
        <div 
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-40 transition-opacity duration-300"
          onClick={() => setShowPreview(false)}
        />
      )}

      {/* 自定义滚动条样式 */}
      <style jsx global>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(168, 85, 247, 0.3);
          border-radius: 3px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(168, 85, 247, 0.5);
        }
      `}</style>
    </div>
  )
}
