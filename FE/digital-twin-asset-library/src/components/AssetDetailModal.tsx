'use client'

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Asset } from '@/context/AssetContext'

interface AssetDetailModalProps {
  asset: Asset | null
  isOpen: boolean
  onClose: () => void
}

export function AssetDetailModal({ asset, isOpen, onClose }: AssetDetailModalProps) {
  const [activeTab, setActiveTab] = useState<'info' | 'code'>('info')

  if (!isOpen || !asset) return null

  return createPortal(
    <div className="fixed inset-0 z-[100] overflow-hidden">
      {/* 背景遮罩 */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-md transition-opacity duration-300"
        onClick={onClose}
      />

      {/* 居中容器 */}
      <div className="relative min-h-full flex items-center justify-center px-4 py-4">
        {/* 模态框主体 */}
        <div className="relative bg-[#0D0D0F] rounded-2xl shadow-2xl max-w-6xl w-full max-h-[calc(100vh-2rem)] overflow-hidden transform transition-all duration-300 animate-modal-in border border-white/10 flex flex-col">
          {/* 顶部渐变装饰 */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-[#8B5CF6] via-[#EC4899] to-[#A855F7]"></div>

          {/* 背景光效 */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            <div className="absolute -top-20 -right-20 w-40 h-40 bg-[#A855F7]/20 rounded-full blur-3xl"></div>
            <div className="absolute -bottom-20 -left-20 w-40 h-40 bg-[#EC4899]/20 rounded-full blur-3xl"></div>
          </div>

          {/* Modal Header */}
          <div className="relative flex justify-between items-center p-6 border-b border-white/10 bg-[#1A1A2E]/30">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-gradient-to-br from-[#A855F7]/30 to-[#EC4899]/30 rounded-xl flex items-center justify-center border border-white/10">
                <span className="text-2xl">{asset.thumbnail}</span>
              </div>
              <div>
                <h2 className="text-xl font-bold text-white">{asset.name}</h2>
                <p className="text-gray-400 text-sm">{asset.description || '暂无描述'}</p>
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

          {/* Modal Content */}
          <div className="relative flex-1 flex overflow-hidden">
            {/* Left - 3D Viewer */}
            <div className="flex-1 bg-gradient-to-br from-[#0D0D0F] to-[#1A1A2E] flex items-center justify-center relative min-h-[400px]">
              {/* 占位图：旋转立方体动画 */}
              <div className="relative">
                <div className="w-24 h-24 border-2 border-[#A855F7]/40 rounded-lg animate-spin" style={{ animationDuration: '10s' }}>
                  <div className="absolute inset-2 border border-[#EC4899]/40 rounded"></div>
                  <div className="absolute inset-4 border border-[#8B5CF6]/40 rounded"></div>
                </div>
                <div className="absolute -inset-8 bg-gradient-to-r from-[#A855F7]/20 to-[#EC4899]/20 rounded-full blur-2xl -z-10"></div>
              </div>

              {/* 模型信息悬浮 */}
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between">
                <div className="flex items-center gap-4 text-sm text-gray-500">
                  <span>格式: GLB/GLTF</span>
                  <span>•</span>
                  <span>大小: 2.5 MB</span>
                </div>
                <div className="flex items-center gap-2">
                  <button className="p-2 bg-white/5 border border-white/10 rounded-lg text-gray-400 hover:text-white hover:border-[#A855F7]/50 transition-all">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                    </svg>
                  </button>
                  <button className="p-2 bg-white/5 border border-white/10 rounded-lg text-gray-400 hover:text-white hover:border-[#A855F7]/50 transition-all">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>

            {/* Right - Info and Code */}
            <div className="w-96 flex flex-col border-l border-white/10 bg-[#1A1A2E]/20">
              {/* Tabs */}
              <div className="flex border-b border-white/10">
                <button
                  onClick={() => setActiveTab('info')}
                  className={`flex-1 px-4 py-3 text-sm font-medium transition-all ${
                    activeTab === 'info'
                      ? 'text-white border-b-2 border-[#A855F7] bg-[#A855F7]/10'
                      : 'text-gray-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-center gap-2">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    信息
                  </div>
                </button>
                <button
                  onClick={() => setActiveTab('code')}
                  className={`flex-1 px-4 py-3 text-sm font-medium transition-all ${
                    activeTab === 'code'
                      ? 'text-white border-b-2 border-[#EC4899] bg-[#EC4899]/10'
                      : 'text-gray-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center justify-center gap-2">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                    </svg>
                    代码
                  </div>
                </button>
              </div>

              {/* Tab Content */}
              <div className="flex-1 overflow-y-auto">
                {activeTab === 'info' && (
                  <div className="p-5 space-y-5">
                    {/* 基本信息 */}
                    <div className="space-y-3">
                      <h4 className="text-sm font-semibold text-gray-300 flex items-center gap-2">
                        <svg className="w-4 h-4 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                        基本信息
                      </h4>
                      <div className="bg-[#0D0D0F]/50 rounded-xl p-4 space-y-3 border border-white/5">
                        <div className="flex justify-between items-center">
                          <span className="text-gray-500 text-sm">模型ID</span>
                          <span className="text-white text-sm font-mono">{asset.id}</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-gray-500 text-sm">文件大小</span>
                          <span className="text-white text-sm">2.5 MB</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-gray-500 text-sm">格式</span>
                          <span className="text-white text-sm">GLB / GLTF</span>
                        </div>
                      </div>
                    </div>

                    {/* 设备描述 */}
                    <div className="space-y-3">
                      <h4 className="text-sm font-semibold text-gray-300 flex items-center gap-2">
                        <svg className="w-4 h-4 text-[#EC4899]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h7" />
                        </svg>
                        设备描述
                      </h4>
                      <div className="bg-[#0D0D0F]/50 rounded-xl p-4 border border-white/5">
                        <p className="text-gray-400 text-sm leading-relaxed">
                          {asset.description || '暂无描述信息'}
                        </p>
                      </div>
                    </div>

                    {/* 技术参数 */}
                    <div className="space-y-3">
                      <h4 className="text-sm font-semibold text-gray-300 flex items-center gap-2">
                        <svg className="w-4 h-4 text-[#8B5CF6]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        </svg>
                        技术参数
                      </h4>
                      <div className="bg-[#0D0D0F]/50 rounded-xl p-4 space-y-3 border border-white/5">
                        <div className="flex justify-between items-center">
                          <span className="text-gray-500 text-sm">工作温度</span>
                          <span className="text-white text-sm">-40°C ~ 120°C</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-gray-500 text-sm">工作压力</span>
                          <span className="text-white text-sm">0 ~ 10 MPa</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-gray-500 text-sm">防护等级</span>
                          <span className="text-white text-sm">IP65</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-gray-500 text-sm">材质</span>
                          <span className="text-white text-sm">304不锈钢</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-gray-500 text-sm">尺寸</span>
                          <span className="text-white text-sm">500 × 300 × 200 mm</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-gray-500 text-sm">重量</span>
                          <span className="text-white text-sm">15 kg</span>
                        </div>
                      </div>
                    </div>

                    {/* 兼容性 */}
                    <div className="space-y-3">
                      <h4 className="text-sm font-semibold text-gray-300">兼容性</h4>
                      <div className="flex flex-wrap gap-2">
                        <span className="px-3 py-1.5 bg-[#A855F7]/20 text-[#C084FC] text-xs rounded-full font-medium border border-[#A855F7]/20">Three.js</span>
                        <span className="px-3 py-1.5 bg-[#EC4899]/20 text-[#F472B6] text-xs rounded-full font-medium border border-[#EC4899]/20">React Three Fiber</span>
                        <span className="px-3 py-1.5 bg-[#8B5CF6]/20 text-[#A78BFA] text-xs rounded-full font-medium border border-[#8B5CF6]/20">Babylon.js</span>
                        <span className="px-3 py-1.5 bg-[#F59E0B]/20 text-[#FBBF24] text-xs rounded-full font-medium border border-[#F59E0B]/20">Unity</span>
                      </div>
                    </div>
                  </div>
                )}

                {activeTab === 'code' && (
                  <div className="p-5 space-y-5">
                    {/* 集成代码 */}
                    <div className="space-y-3">
                      <h4 className="text-sm font-semibold text-gray-300 flex items-center gap-2">
                        <svg className="w-4 h-4 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                        </svg>
                        集成代码
                      </h4>
                      <p className="text-gray-500 text-sm">
                        将此3D模型集成到您的数字孪生场景中
                      </p>

                      {/* Code Editor */}
                      <div className="bg-[#0D0D0F] rounded-xl overflow-hidden border border-white/10">
                        <div className="bg-[#1A1A2E]/50 px-3 py-2 flex items-center justify-between border-b border-white/5">
                          <span className="text-xs text-gray-400">JavaScript / Three.js</span>
                          <button className="text-xs text-[#A855F7] hover:text-[#C084FC] transition-colors">
                            复制代码
                          </button>
                        </div>
                        <pre className="p-4 text-sm text-green-400 overflow-x-auto max-h-64">
                          <code>{asset.code || '// 暂无控制代码'}</code>
                        </pre>
                      </div>

                      {/* Action Buttons */}
                      <div className="space-y-2">
                        <button className="w-full px-4 py-2.5 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-xl hover:from-[#7C3AED] hover:to-[#DB2777] transition-all shadow-lg flex items-center justify-center gap-2">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                          </svg>
                          <span>下载模型</span>
                        </button>
                        <button className="w-full px-4 py-2.5 bg-white/5 border border-white/10 text-gray-300 rounded-xl hover:bg-white/10 hover:border-[#A855F7]/50 hover:text-white transition-all flex items-center justify-center gap-2">
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
                          </svg>
                          <span>查看API文档</span>
                        </button>
                      </div>
                    </div>

                    {/* 快速开始 */}
                    <div className="space-y-3">
                      <h4 className="text-sm font-semibold text-gray-300">快速开始</h4>
                      <div className="space-y-2">
                        <div className="bg-[#A855F7]/10 border border-[#A855F7]/20 rounded-xl p-3">
                          <p className="text-[#C084FC] text-sm font-mono">npm install @threepipe/client</p>
                          <p className="text-gray-500 text-xs mt-1">安装Threepipe客户端SDK</p>
                        </div>
                        <div className="bg-[#EC4899]/10 border border-[#EC4899]/20 rounded-xl p-3">
                          <p className="text-[#F472B6] text-sm font-mono">import {'{'} {asset.name.replace(/\s/g, '')} {'}'} from '@/assets/models'</p>
                          <p className="text-gray-500 text-xs mt-1">导入3D模型组件</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="relative flex justify-end gap-3 p-4 border-t border-white/10 bg-[#1A1A2E]/30">
            <button
              onClick={onClose}
              className="px-4 py-2 text-gray-400 hover:text-white transition-colors"
            >
              关闭
            </button>
            <button className="px-4 py-2 bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-white rounded-lg hover:from-[#7C3AED] hover:to-[#DB2777] transition-all shadow-lg shadow-purple-500/20">
              下载模型
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
