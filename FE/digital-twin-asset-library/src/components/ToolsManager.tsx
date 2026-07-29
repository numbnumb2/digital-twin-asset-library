'use client'

import { useState } from 'react'
import { ToolConfig, ToastData, ToolFile } from '@/types/model-configs'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { ToolUploadModal } from './ToolUploadModal'
import { FilePreviewModal } from './FilePreviewModal'

interface ToolsManagerProps {
  onToast: (toast: ToastData) => void
}

export function ToolsManager({ onToast }: ToolsManagerProps) {
  const [tools, setTools] = useState<ToolConfig[]>([
    {
      id: 'tool-1',
      name: '数据处理器',
      description: '处理传感器数据并生成报告',
      callType: 'function_call',
      files: [
        {
          id: 'file-1',
          name: 'data_processor.py',
          size: 2048,
          type: '.py',
          uploadedAt: '2024-01-15T10:00:00Z'
        }
      ],
      createdAt: '2024-01-15T10:00:00Z',
      updatedAt: '2024-01-15T10:00:00Z'
    },
    {
      id: 'tool-2',
      name: '模型验证器',
      description: '验证3D模型的完整性和格式正确性',
      callType: 'local_script',
      files: [
        {
          id: 'file-2',
          name: 'model_validator.js',
          size: 1536,
          type: '.js',
          uploadedAt: '2024-01-16T14:00:00Z'
        }
      ],
      createdAt: '2024-01-16T14:00:00Z',
      updatedAt: '2024-01-16T14:00:00Z'
    }
  ])
  
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingTool, setEditingTool] = useState<ToolConfig | null>(null)
  const [isContentExpanded, setIsContentExpanded] = useState(true)
  const [previewFile, setPreviewFile] = useState<ToolFile | null>(null)

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`
  }

  const getFileIcon = (fileType: string): string => {
    switch (fileType) {
      case '.py':
        return '🐍'
      case '.js':
      case '.jsx':
        return '⚡'
      case '.ts':
      case '.tsx':
        return '📘'
      case '.json':
        return '📋'
      case '.yaml':
      case '.yml':
        return '⚙️'
      case '.sh':
        return '🖥️'
      default:
        return '📄'
    }
  }

  const getCallTypeLabel = (callType: string): string => {
    switch (callType) {
      case 'function_call':
        return '函数调用'
      case 'api_endpoint':
        return 'API 端点'
      case 'local_script':
        return '本地脚本'
      default:
        return callType
    }
  }

  const handleSave = async (data: Omit<ToolConfig, 'id' | 'createdAt' | 'updatedAt'>) => {
    try {
      if (editingTool) {
        // 编辑模式
        const updated = tools.map(tool => 
          tool.id === editingTool.id 
            ? { ...tool, ...data, updatedAt: new Date().toISOString() }
            : tool
        )
        setTools(updated)
        onToast({ message: '✅ 工具已更新', type: 'success' })
      } else {
        // 添加模式
        const newTool: ToolConfig = {
          ...data,
          id: `tool-${Date.now()}`,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
        setTools([...tools, newTool])
        onToast({ message: '✅ 工具已添加', type: 'success' })
      }
      
      setIsModalOpen(false)
      setEditingTool(null)
    } catch (error) {
      onToast({ message: '❌ 保存失败', type: 'error' })
    }
  }

  const handleEdit = (tool: ToolConfig) => {
    setEditingTool(tool)
    setIsModalOpen(true)
  }

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`确定要删除工具 "${name}" 吗？`)) return

    try {
      setTools(tools.filter(tool => tool.id !== id))
      onToast({ message: '✅ 工具已删除', type: 'success' })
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
            setEditingTool(null)
            setIsModalOpen(true)
          }}
          className="px-4 py-2 bg-gradient-to-r from-[#A855F7] to-[#EC4899] text-white rounded-lg hover:from-[#7C3AED] hover:to-[#DB2777] transition-all font-medium text-sm shadow-lg flex items-center gap-2"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          添加工具
        </button>

        {/* 展开/收缩按钮 */}
        {tools.length > 0 && (
          <button
            onClick={() => setIsContentExpanded(!isContentExpanded)}
            className="w-full flex items-center justify-between px-4 py-3 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 transition-all"
          >
            <span className="text-sm text-gray-400">已配置工具 ({tools.length})</span>
            {isContentExpanded ? (
              <ChevronDown className="w-5 h-5 text-gray-400 transition-transform duration-300" />
            ) : (
              <ChevronRight className="w-5 h-5 text-gray-400 transition-transform duration-300" />
            )}
          </button>
        )}

        {/* 已配置工具列表 - 卡片网格布局 */}
        <div 
          className={`transition-all duration-300 ease-in-out overflow-hidden ${
            isContentExpanded ? 'max-h-[2000px] opacity-100' : 'max-h-0 opacity-0'
          }`}
        >
          <div className="grid grid-cols-2 gap-3">
            {tools.map((tool) => (
              <div
                key={tool.id}
                className="bg-white/5 border border-white/10 rounded-xl p-4 hover:bg-white/[0.07] transition-all flex flex-col"
              >
                {/* 工具名称和调用形式 */}
                <div className="flex items-start justify-between mb-2">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <div className="w-10 h-10 bg-gradient-to-br from-[#A855F7] to-[#EC4899] rounded-lg flex items-center justify-center text-xl shrink-0">
                      🔧
                    </div>
                    <div className="flex-1 min-w-0">
                      <h4 className="text-white font-medium truncate text-sm">{tool.name}</h4>
                      <span className="px-2 py-0.5 bg-[#A855F7]/20 text-[#A855F7] text-xs rounded-full">
                        {getCallTypeLabel(tool.callType)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 描述 */}
                <p className="text-xs text-gray-400 mb-3 line-clamp-2 flex-1">
                  {tool.description}
                </p>

                {/* 文件列表 */}
                <div className="space-y-2 mb-3">
                  <p className="text-xs text-gray-500 flex items-center gap-1">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                    </svg>
                    文件 ({tool.files.length})
                  </p>
                  {tool.files.slice(0, 2).map((file) => (
                    <div
                      key={file.id}
                      className="flex items-center gap-2 text-xs"
                    >
                      <span>{getFileIcon(file.type)}</span>
                      <span className="text-gray-300 truncate flex-1">{file.name}</span>
                      <button
                        onClick={() => setPreviewFile(file)}
                        className="p-1 text-gray-500 hover:text-white hover:bg-white/10 rounded transition-all"
                        title="预览"
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                        </svg>
                      </button>
                    </div>
                  ))}
                  {tool.files.length > 2 && (
                    <p className="text-xs text-gray-500">
                      +{tool.files.length - 2} 个文件
                    </p>
                  )}
                </div>

                {/* 操作按钮 */}
                <div className="flex gap-2">
                  <button
                    onClick={() => handleEdit(tool)}
                    className="flex-1 py-2 bg-white/5 border border-white/10 rounded-lg text-gray-300 hover:text-white hover:bg-white/10 transition-all text-sm"
                  >
                    编辑
                  </button>
                  <button
                    onClick={() => handleDelete(tool.id, tool.name)}
                    className="flex-1 py-2 bg-white/5 border border-white/10 rounded-lg text-gray-300 hover:text-red-400 hover:bg-red-500/10 transition-all text-sm"
                  >
                    删除
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 空状态 */}
        {tools.length === 0 && (
          <div className="text-center py-8 text-gray-500">
            <svg className="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            <p className="text-sm">暂无工具配置</p>
            <p className="text-xs mt-1">点击上方按钮添加工具</p>
          </div>
        )}
      </div>

      {/* 工具配置弹窗 */}
      {isModalOpen && (
        <ToolUploadModal
          mode={editingTool ? 'edit' : 'add'}
          config={editingTool}
          onClose={() => {
            setIsModalOpen(false)
            setEditingTool(null)
          }}
          onSave={handleSave}
        />
      )}

      {/* 文件预览模态框 */}
      {previewFile && (
        <FilePreviewModal
          file={previewFile}
          onClose={() => setPreviewFile(null)}
        />
      )}
    </>
  )
}
