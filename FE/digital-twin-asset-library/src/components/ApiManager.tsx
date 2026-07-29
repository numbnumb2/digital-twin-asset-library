'use client'

import { useState } from 'react'
import { ApiConfig, ToastData } from '@/types/model-configs'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { ApiConfigModal } from './ApiConfigModal'

interface ApiManagerProps {
  onToast: (toast: ToastData) => void
}

export function ApiManager({ onToast }: ApiManagerProps) {
  const [apis, setApis] = useState<ApiConfig[]>([
    {
      id: 'api-1',
      name: 'OpenAI GPT-4',
      url: 'https://api.openai.com/v1',
      apiKey: 'sk-xxxxxxxxxxxxx',
      modelName: 'gpt-4',
      capabilities: ['text_generation', 'code_completion', 'function_calling', 'image_understanding'],
      contextWindow: 128000,
      outputPort: 'text',
      createdAt: '2024-01-15T10:00:00Z',
      updatedAt: '2024-01-15T10:00:00Z'
    },
    {
      id: 'api-2',
      name: 'Claude 3 Opus',
      url: 'https://api.anthropic.com',
      apiKey: 'sk-yyyyyyyyyyyyy',
      modelName: 'claude-3-opus',
      capabilities: ['text_generation', 'code_completion', 'image_understanding'],
      contextWindow: 200000,
      outputPort: 'streaming',
      createdAt: '2024-01-16T14:30:00Z',
      updatedAt: '2024-01-16T14:30:00Z'
    }
  ])
  
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingApi, setEditingApi] = useState<ApiConfig | null>(null)
  const [isContentExpanded, setIsContentExpanded] = useState(true)

  const handleSave = (data: Omit<ApiConfig, 'id' | 'createdAt' | 'updatedAt'>) => {
    try {
      if (editingApi) {
        // 编辑模式
        const updated = apis.map(api => 
          api.id === editingApi.id 
            ? { ...api, ...data, updatedAt: new Date().toISOString() }
            : api
        )
        setApis(updated)
        onToast({ message: '✅ API 配置已更新', type: 'success' })
      } else {
        // 添加模式
        const newApi: ApiConfig = {
          ...data,
          id: `api-${Date.now()}`,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
        setApis([...apis, newApi])
        onToast({ message: '✅ API 配置已添加', type: 'success' })
      }
      
      setIsModalOpen(false)
      setEditingApi(null)
    } catch (error) {
      onToast({ message: '❌ 保存失败', type: 'error' })
    }
  }

  const handleEdit = (api: ApiConfig) => {
    setEditingApi(api)
    setIsModalOpen(true)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('确定要删除这个 API 配置吗？')) return

    try {
      setApis(apis.filter(api => api.id !== id))
      onToast({ message: '✅ API 配置已删除', type: 'success' })
    } catch (error) {
      onToast({ message: '❌ 删除失败', type: 'error' })
    }
  }

  return (
    <>
      <div className="space-y-3">
        {/* 添加按钮 */}
        <button
          onClick={() => {
            setEditingApi(null)
            setIsModalOpen(true)
          }}
          className="px-4 py-2 bg-gradient-to-r from-[#A855F7] to-[#EC4899] text-white rounded-lg hover:from-[#7C3AED] hover:to-[#DB2777] transition-all font-medium text-sm shadow-lg flex items-center gap-2"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          添加 API 配置
        </button>

        {/* 展开/收缩按钮 */}
        {apis.length > 0 && (
          <button
            onClick={() => setIsContentExpanded(!isContentExpanded)}
            className="w-full flex items-center justify-between px-4 py-3 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 transition-all"
          >
            <span className="text-sm text-gray-400">已配置列表 ({apis.length})</span>
            {isContentExpanded ? (
              <ChevronDown className="w-5 h-5 text-gray-400 transition-transform duration-300" />
            ) : (
              <ChevronRight className="w-5 h-5 text-gray-400 transition-transform duration-300" />
            )}
          </button>
        )}

        {/* 已配置列表 - 紧凑列表布局 */}
        <div 
          className={`transition-all duration-300 ease-in-out overflow-hidden ${
            isContentExpanded ? 'max-h-[2000px] opacity-100' : 'max-h-0 opacity-0'
          }`}
        >
          <div className="space-y-2">
            {apis.map((api) => (
              <div
                key={api.id}
                className="bg-white/5 border border-white/10 rounded-xl p-4 hover:bg-white/[0.07] transition-all"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <span className="text-2xl">🌐</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <h4 className="text-white font-medium truncate">{api.name}</h4>
                        <span className="px-2 py-0.5 bg-[#A855F7]/20 text-[#A855F7] text-xs rounded-full shrink-0">
                          {api.modelName}
                        </span>
                      </div>
                      <p className="text-sm text-gray-400 truncate">{api.url}</p>
                    </div>
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button
                      onClick={() => handleEdit(api)}
                      className="px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-gray-300 hover:text-white hover:bg-white/10 transition-all text-sm"
                    >
                      编辑
                    </button>
                    <button
                      onClick={() => handleDelete(api.id)}
                      className="px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-gray-300 hover:text-red-400 hover:bg-red-500/10 transition-all text-sm"
                    >
                      删除
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 空状态 */}
        {apis.length === 0 && (
          <div className="text-center py-8 text-gray-500">
            <svg className="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
            </svg>
            <p className="text-sm">暂无 API 配置</p>
            <p className="text-xs mt-1">点击上方按钮添加</p>
          </div>
        )}
      </div>

      {/* API 配置弹窗 */}
      {isModalOpen && (
        <ApiConfigModal
          mode={editingApi ? 'edit' : 'add'}
          config={editingApi}
          onClose={() => {
            setIsModalOpen(false)
            setEditingApi(null)
          }}
          onSave={handleSave}
        />
      )}
    </>
  )
}
