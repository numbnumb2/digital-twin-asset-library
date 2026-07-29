'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Asset, useAssets } from '@/context/AssetContext'
import { Scene as ThreeScene } from './ThreeScene'

interface ModelViewerProps {
  asset: Asset
  onClose: () => void
  showEditModal: () => void
}

export function ModelViewer({ asset, onClose, showEditModal }: ModelViewerProps) {
  const { deviceTypes, sceneTypes, deleteAsset } = useAssets()
  const [activeTab, setActiveTab] = useState<'preview' | 'info' | 'code'>('preview')
  const [exportFormat, setExportFormat] = useState<'fbx' | 'obj' | 'gltf'>('fbx')

  const deviceType = deviceTypes.find(dt => dt.id === asset.deviceType)
  const sceneType = sceneTypes.find(st => st.id === asset.sceneType)

  const handleExportModel = () => {
    const modelData = {
      name: asset.name,
      format: exportFormat,
      description: asset.description,
      code: asset.code,
      csharpCode: asset.csharpCode,
      exportedAt: new Date().toISOString(),
    }

    const blob = new Blob([JSON.stringify(modelData, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${asset.name.replace(/\s+/g, '_')}_model.${exportFormat}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleExportCode = (codeType: 'code' | 'csharpCode') => {
    const code = codeType === 'code' ? asset.code : asset.csharpCode
    const extension = codeType === 'code' ? 'js' : 'cs'

    const blob = new Blob([code || ''], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${asset.name.replace(/\s+/g, '_')}_${codeType}.${extension}`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleDelete = () => {
    if (confirm('确定要删除这个资产吗？此操作不可恢复。')) {
      deleteAsset(asset.id)
      onClose()
    }
  }

  const handleDownloadOriginal = async () => {
    if (!asset.modelUrl) {
      console.error('No model URL available')
      return
    }

    try {
      const response = await fetch(asset.modelUrl)
      if (!response.ok) {
        throw new Error('Failed to download file')
      }
      
      const blob = await response.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = asset.modelFile || asset.name
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (error) {
      console.error('Download failed:', error)
      alert('下载失败，请稍后重试')
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-[100] overflow-y-auto py-4">
      {/* 背景遮罩 */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-md transition-opacity duration-300"
        onClick={onClose}
      />

      {/* 居中容器 */}
      <div className="relative min-h-full flex items-center justify-center px-4">
        {/* 模态框主体 */}
        <div className="relative bg-[#0D0D0F] rounded-2xl shadow-2xl max-w-6xl w-full max-h-[calc(100vh-2rem)] overflow-hidden transform transition-all duration-300 animate-modal-in border border-white/10 flex flex-col">
          {/* 顶部渐变装饰 */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#8B5CF6] via-[#EC4899] to-[#A855F7]"></div>

          {/* 背景光效 */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <div className="absolute -top-20 -right-20 w-40 h-40 bg-[#A855F7]/20 rounded-full blur-3xl"></div>
            <div className="absolute -bottom-20 -left-20 w-40 h-40 bg-[#EC4899]/20 rounded-full blur-3xl"></div>
          </div>

          {/* Header */}
          <div className="relative bg-gradient-to-r from-[#A855F7]/20 to-[#EC4899]/20 px-6 py-4 flex items-center justify-between border-b border-white/10">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-[#0D0D0F]/50 backdrop-blur rounded-xl flex items-center justify-center border border-white/10 shadow-lg">
                <span className="text-3xl">{asset.thumbnail}</span>
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">{asset.name}</h2>
                <div className="flex items-center gap-2 mt-1">
                  {deviceType && (
                    <span className="inline-flex items-center px-2.5 py-1 bg-[#A855F7]/30 text-white text-xs rounded-full font-medium border border-[#A855F7]/30">
                      {deviceType.icon} {deviceType.name}
                    </span>
                  )}
                  {sceneType && (
                    <span className="inline-flex items-center px-2.5 py-1 bg-[#EC4899]/30 text-white text-xs rounded-full font-medium border border-[#EC4899]/30">
                      {sceneType.icon} {sceneType.name}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-2 text-gray-400 hover:text-white hover:bg-white/10 rounded-lg transition-all"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Tabs */}
          <div className="flex border-b border-white/10 bg-[#1A1A2E]/30">
            <button
              onClick={() => setActiveTab('preview')}
              className={`flex-1 py-3 px-6 text-sm font-medium transition-all ${
                activeTab === 'preview'
                  ? 'text-white border-b-2 border-[#A855F7] bg-[#A855F7]/10'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <div className="flex items-center justify-center gap-2">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
                3D预览
              </div>
            </button>
            <button
              onClick={() => setActiveTab('info')}
              className={`flex-1 py-3 px-6 text-sm font-medium transition-all ${
                activeTab === 'info'
                  ? 'text-white border-b-2 border-[#EC4899] bg-[#EC4899]/10'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <div className="flex items-center justify-center gap-2">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                设备介绍
              </div>
            </button>
            <button
              onClick={() => setActiveTab('code')}
              className={`flex-1 py-3 px-6 text-sm font-medium transition-all ${
                activeTab === 'code'
                  ? 'text-white border-b-2 border-[#8B5CF6] bg-[#8B5CF6]/10'
                  : 'text-gray-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <div className="flex items-center justify-center gap-2">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                </svg>
                代码
              </div>
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-hidden flex">
            {/* Left Panel - 3D Preview or Info or Code */}
            <div className="flex-1 overflow-hidden bg-gradient-to-br from-[#0D0D0F] to-[#1A1A2E]">
              {activeTab === 'preview' && (
                <div className="h-full relative bg-gradient-to-br from-[#0D0D0F] to-[#1A1A2E]">
                  <ThreeScene modelUrl={asset.modelUrl} />
                  {/* 操作提示 */}
                  <div className="absolute bottom-5 left-1/2 -translate-x-1/2 bg-[#1A1A2E]/90 backdrop-blur-sm px-4 py-2 rounded-xl text-xs text-gray-400 border border-white/10 pointer-events-none z-10">
                    <div className="flex items-center gap-4">
                      <span className="flex items-center gap-1">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122" />
                        </svg>
                        拖动旋转
                      </span>
                      <span className="flex items-center gap-1">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v3m0 0v3m0-3h3m-3 0H7" />
                        </svg>
                        滚轮缩放
                      </span>
                      <span className="flex items-center gap-1">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                        </svg>
                        右键平移
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'info' && (
                <div className="h-full overflow-auto p-6 space-y-6">
                  {/* 设备描述 */}
                  <div className="bg-[#1A1A2E]/60 backdrop-blur-xl border border-white/10 rounded-2xl p-6">
                    <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                      <svg className="w-5 h-5 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      设备描述
                    </h3>
                    <p className="text-gray-300 leading-relaxed">{asset.description || '暂无描述信息'}</p>
                  </div>

                  {/* 基本信息 */}
                  <div className="bg-[#1A1A2E]/60 backdrop-blur-xl border border-white/10 rounded-2xl p-6">
                    <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                      <svg className="w-5 h-5 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      基本信息
                    </h3>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="bg-[#0D0D0F]/50 rounded-xl p-4 border border-white/5">
                        <p className="text-xs text-gray-500 mb-1">设备类型</p>
                        <p className="text-sm font-medium text-white flex items-center gap-2">
                          {deviceType?.icon} {deviceType?.name || '未分类'}
                        </p>
                      </div>
                      <div className="bg-[#0D0D0F]/50 rounded-xl p-4 border border-white/5">
                        <p className="text-xs text-gray-500 mb-1">工业场景</p>
                        <p className="text-sm font-medium text-white flex items-center gap-2">
                          {sceneType?.icon} {sceneType?.name || '未分类'}
                        </p>
                      </div>
                      <div className="bg-[#0D0D0F]/50 rounded-xl p-4 border border-white/5">
                        <p className="text-xs text-gray-500 mb-1">创建时间</p>
                        <p className="text-sm font-medium text-white">
                          {new Date(asset.createdAt).toLocaleDateString('zh-CN')}
                        </p>
                      </div>
                      <div className="bg-[#0D0D0F]/50 rounded-xl p-4 border border-white/5">
                        <p className="text-xs text-gray-500 mb-1">模型格式</p>
                        <p className="text-sm font-medium text-white">
                          {asset.modelFile?.split('.').pop()?.toUpperCase() || 'GLB'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* 技术参数 */}
                  <div className="bg-[#1A1A2E]/60 backdrop-blur-xl border border-white/10 rounded-2xl p-6">
                    <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                      <svg className="w-5 h-5 text-[#8B5CF6]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      技术参数
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex justify-between items-center py-2 border-b border-white/5">
                        <span className="text-gray-400 text-sm">工作温度</span>
                        <span className="text-white text-sm">-40°C ~ 120°C</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-white/5">
                        <span className="text-gray-400 text-sm">工作压力</span>
                        <span className="text-white text-sm">0 ~ 10 MPa</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-white/5">
                        <span className="text-gray-400 text-sm">防护等级</span>
                        <span className="text-white text-sm">IP65</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-white/5">
                        <span className="text-gray-400 text-sm">材质</span>
                        <span className="text-white text-sm">304不锈钢</span>
                      </div>
                      <div className="flex justify-between items-center py-2 border-b border-white/5">
                        <span className="text-gray-400 text-sm">尺寸</span>
                        <span className="text-white text-sm">500×300×200</span>
                      </div>
                      <div className="flex justify-between items-center py-2">
                        <span className="text-gray-400 text-sm">重量</span>
                        <span className="text-white text-sm">15 kg</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'code' && (
                <div className="h-full overflow-auto p-6 space-y-6">
                  {/* JavaScript 代码 */}
                  {asset.code && (
                    <div className="bg-[#0D0D0F] rounded-2xl overflow-hidden border border-white/10">
                      <div className="bg-[#1A1A2E]/50 px-4 py-3 flex items-center justify-between border-b border-white/5">
                        <div className="flex items-center gap-2">
                          <div className="w-3 h-3 rounded-full bg-green-500"></div>
                          <span className="text-sm text-gray-300">JavaScript/TypeScript</span>
                        </div>
                        <button
                          onClick={() => handleExportCode('code')}
                          className="flex items-center gap-1 px-3 py-1.5 text-xs text-[#A855F7] hover:text-[#C084FC] hover:bg-[#A855F7]/10 rounded-lg transition-all"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                          </svg>
                          导出
                        </button>
                      </div>
                      <pre className="p-4 text-sm text-green-400 overflow-x-auto max-h-64 font-mono">
                        <code>{asset.code}</code>
                      </pre>
                    </div>
                  )}

                  {/* Unity C# 代码 */}
                  {asset.csharpCode && (
                    <div className="bg-[#0D0D0F] rounded-2xl overflow-hidden border border-white/10">
                      <div className="bg-[#1A1A2E]/50 px-4 py-3 flex items-center justify-between border-b border-white/5">
                        <div className="flex items-center gap-2">
                          <div className="w-3 h-3 rounded-full bg-blue-500"></div>
                          <span className="text-sm text-gray-300">Unity C#</span>
                        </div>
                        <button
                          onClick={() => handleExportCode('csharpCode')}
                          className="flex items-center gap-1 px-3 py-1.5 text-xs text-[#EC4899] hover:text-[#F472B6] hover:bg-[#EC4899]/10 rounded-lg transition-all"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                          </svg>
                          导出
                        </button>
                      </div>
                      <pre className="p-4 text-sm text-blue-400 overflow-x-auto max-h-64 font-mono">
                        <code>{asset.csharpCode}</code>
                      </pre>
                    </div>
                  )}

                  {!asset.code && !asset.csharpCode && (
                    <div className="flex flex-col items-center justify-center py-12 text-gray-500">
                      <svg className="w-16 h-16 mb-4 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                      </svg>
                      <p className="text-lg">暂无控制代码</p>
                      <p className="text-sm">点击"编辑资产"添加控制代码</p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Right Panel - Actions (固定在右侧，不随Tab切换变化) */}
            <div className="w-[340px] bg-[#1A1A2E]/40 border-l border-white/10 flex flex-col overflow-auto">
              <div className="p-5 flex-1 space-y-6">

                {/* 快捷操作区块 */}
                <div>
                  <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <svg className="w-3.5 h-3.5 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                    </svg>
                    快捷操作
                  </h3>
                  <div className="space-y-2.5">
                    <button
                      onClick={showEditModal}
                      className="w-full flex items-center justify-center gap-2.5 px-4 py-3.5 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-xl hover:from-[#7C3AED] hover:to-[#DB2777] transition-all shadow-lg shadow-purple-500/20 text-sm font-medium"
                    >
                      <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2V7a2 2 0 00-2-2h-1m-4-4v4m0 0h4m-4 0h-4" />
                      </svg>
                      编辑资产
                    </button>

                    <button className="w-full flex items-center justify-center gap-2.5 px-4 py-3.5 bg-[#0D0D0F]/80 border border-white/10 text-white rounded-xl hover:bg-[#A855F7]/15 hover:border-[#A855F7]/40 transition-all text-sm font-medium">
                      <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                      </svg>
                      添加到场景
                    </button>

                    <button
                      onClick={handleDownloadOriginal}
                      disabled={!asset.modelUrl}
                      className="w-full flex items-center justify-center gap-2.5 px-4 py-3.5 bg-[#0D0D0F]/80 border border-white/10 text-white rounded-xl hover:bg-[#EC4899]/15 hover:border-[#EC4899]/40 transition-all text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                      </svg>
                      下载原文件
                    </button>
                  </div>
                </div>

                {/* 分隔线 */}
                <div className="border-t border-white/5" />

                {/* 导出模型区块 */}
                <div>
                  <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <svg className="w-3.5 h-3.5 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    导出模型
                  </h3>
                  <div className="bg-[#A855F7]/8 border border-[#A855F7]/15 rounded-2xl p-4">
                    <div className="flex gap-2 mb-3">
                      {(['fbx', 'obj', 'gltf'] as const).map((format) => (
                        <button
                          key={format}
                          onClick={() => setExportFormat(format as 'fbx' | 'obj' | 'gltf')}
                          className={`flex-1 px-3 py-2 text-xs font-semibold rounded-lg transition-all ${
                            exportFormat === format
                              ? 'bg-[#A855F7] text-white shadow-md shadow-[#A855F7]/30'
                              : 'bg-[#0D0D0F]/60 border border-white/10 text-gray-400 hover:text-white hover:border-[#A855F7]/40'
                          }`}
                        >
                          {format.toUpperCase()}
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={handleExportModel}
                      className="w-full px-4 py-3 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-xl hover:from-[#7C3AED] hover:to-[#DB2777] transition-all shadow-lg text-sm font-medium"
                    >
                      导出模型文件
                    </button>
                  </div>
                </div>

                {/* 分隔线 */}
                <div className="border-t border-white/5" />

                {/* 危险操作区块 */}
                <div>
                  <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <svg className="w-3.5 h-3.5 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" />
                    </svg>
                    危险操作
                  </h3>
                  <button
                    onClick={handleDelete}
                    className="w-full flex items-center justify-center gap-2.5 px-4 py-3.5 border border-red-500/25 rounded-xl text-red-400 hover:bg-red-500/15 hover:border-red-500/40 transition-all text-sm font-medium"
                  >
                    <svg className="w-4.5 h-4.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                    删除资产
                  </button>
                </div>

                {/* 分隔线 */}
                <div className="border-t border-white/5" />

                {/* 模型信息区块 */}
                <div>
                  <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3 flex items-center gap-2">
                    <svg className="w-3.5 h-3.5 text-[#8B5CF6]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    模型信息
                  </h3>
                  <div className="bg-[#0D0D0F]/50 border border-white/8 rounded-2xl p-4 space-y-3">
                    <div className="flex justify-between items-center">
                      <span className="text-gray-500 text-xs">模型ID</span>
                      <span className="text-white font-mono text-xs bg-white/5 px-2 py-0.5 rounded">{asset.id.slice(0, 12)}...</span>
                    </div>
                    <div className="h-px bg-white/5" />
                    <div className="flex justify-between items-center">
                      <span className="text-gray-500 text-xs">文件大小</span>
                      <span className="text-white text-xs">2.5 MB</span>
                    </div>
                    <div className="h-px bg-white/5" />
                    <div className="flex justify-between items-center">
                      <span className="text-gray-500 text-xs">格式</span>
                      <span className="text-white text-xs bg-[#A855F7]/15 text-[#C084FC] px-2 py-0.5 rounded font-medium">{asset.modelFile?.split('.').pop()?.toUpperCase() || 'GLB'}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
