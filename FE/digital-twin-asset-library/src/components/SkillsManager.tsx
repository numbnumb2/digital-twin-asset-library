'use client'

import { useState } from 'react'
import { SkillConfig, ToastData } from '@/types/model-configs'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { SkillConfigModal } from './SkillConfigModal'

interface SkillsManagerProps {
  onToast: (toast: ToastData) => void
}

export function SkillsManager({ onToast }: SkillsManagerProps) {
  const [skills, setSkills] = useState<SkillConfig[]>([
    {
      id: 'skill-1',
      name: '代码生成助手',
      description: '自动生成工业设备控制代码',
      codeContent: `function generateControlCode(deviceType, params) {
  // 根据设备类型生成控制代码
  switch(deviceType) {
    case 'robot':
      return generateRobotCode(params);
    case 'conveyor':
      return generateConveyorCode(params);
    default:
      return generateDefaultCode(params);
  }
}`,
      toolCallType: 'function_call',
      references: [],
      isEnabled: true,
      createdAt: '2024-01-15T10:00:00Z',
      updatedAt: '2024-01-15T10:00:00Z'
    },
    {
      id: 'skill-2',
      name: '场景分析器',
      description: '分析工业场景并提供优化建议',
      codeContent: `function analyzeScene(sceneData) {
  // 分析场景数据
  const metrics = calculateMetrics(sceneData);
  const suggestions = generateSuggestions(metrics);
  return { metrics, suggestions };
}`,
      toolCallType: 'prompt_template',
      references: [],
      isEnabled: false,
      createdAt: '2024-01-16T09:00:00Z',
      updatedAt: '2024-01-16T09:00:00Z'
    }
  ])
  
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingSkill, setEditingSkill] = useState<SkillConfig | null>(null)
  const [isContentExpanded, setIsContentExpanded] = useState(true)

  const handleSave = (data: Omit<SkillConfig, 'id' | 'createdAt' | 'updatedAt'>) => {
    try {
      if (editingSkill) {
        // 编辑模式
        const updated = skills.map(skill => 
          skill.id === editingSkill.id 
            ? { ...skill, ...data, updatedAt: new Date().toISOString() }
            : skill
        )
        setSkills(updated)
        onToast({ message: '✅ Skill 已更新', type: 'success' })
      } else {
        // 添加模式
        const newSkill: SkillConfig = {
          ...data,
          id: `skill-${Date.now()}`,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
        setSkills([...skills, newSkill])
        onToast({ message: '✅ Skill 已添加', type: 'success' })
      }
      
      setIsModalOpen(false)
      setEditingSkill(null)
    } catch (error) {
      onToast({ message: '❌ 保存失败', type: 'error' })
    }
  }

  const handleEdit = (skill: SkillConfig) => {
    setEditingSkill(skill)
    setIsModalOpen(true)
  }

  const handleToggle = (id: string) => {
    const updated = skills.map(skill => 
      skill.id === id ? { ...skill, isEnabled: !skill.isEnabled } : skill
    )
    setSkills(updated)
    onToast({ message: `✅ 已${updated.find(s => s.id === id)?.isEnabled ? '启用' : '禁用'}`, type: 'success' })
  }

  const handleDelete = async (id: string) => {
    if (!confirm('确定要删除这个 Skill 吗？')) return

    try {
      setSkills(skills.filter(skill => skill.id !== id))
      onToast({ message: '✅ Skill 已删除', type: 'success' })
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
            setEditingSkill(null)
            setIsModalOpen(true)
          }}
          className="px-4 py-2 bg-gradient-to-r from-[#A855F7] to-[#EC4899] text-white rounded-lg hover:from-[#7C3AED] hover:to-[#DB2777] transition-all font-medium text-sm shadow-lg flex items-center gap-2"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          添加 Skill
        </button>

        {/* 展开/收缩按钮 */}
        {skills.length > 0 && (
          <button
            onClick={() => setIsContentExpanded(!isContentExpanded)}
            className="w-full flex items-center justify-between px-4 py-3 bg-white/5 border border-white/10 rounded-xl hover:bg-white/10 transition-all"
          >
            <span className="text-sm text-gray-400">已配置列表 ({skills.length})</span>
            {isContentExpanded ? (
              <ChevronDown className="w-5 h-5 text-gray-400 transition-transform duration-300" />
            ) : (
              <ChevronRight className="w-5 h-5 text-gray-400 transition-transform duration-300" />
            )}
          </button>
        )}

        {/* 已配置列表 - 卡片网格布局 */}
        <div 
          className={`transition-all duration-300 ease-in-out overflow-hidden ${
            isContentExpanded ? 'max-h-[2000px] opacity-100' : 'max-h-0 opacity-0'
          }`}
        >
          <div className="grid grid-cols-2 gap-3">
            {skills.map((skill) => (
              <div
                key={skill.id}
                className="bg-white/5 border border-white/10 rounded-xl p-4 hover:bg-white/[0.07] transition-all flex flex-col"
              >
                {/* 头部：图标 + 名称 + 开关 */}
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <span className="text-2xl">⚡</span>
                    <h4 className="text-white font-medium truncate">{skill.name}</h4>
                  </div>
                  {/* 启用/禁用开关 */}
                  <button
                    onClick={() => handleToggle(skill.id)}
                    className={`ml-2 px-3 py-1 rounded-lg text-xs font-medium transition-all shrink-0 ${
                      skill.isEnabled
                        ? 'bg-gradient-to-r from-[#A855F7] to-[#EC4899] text-white'
                        : 'bg-white/5 border border-white/10 text-gray-400'
                    }`}
                  >
                    {skill.isEnabled ? '启用' : '禁用'}
                  </button>
                </div>

                {/* 描述 */}
                <p className="text-sm text-gray-400 mb-3 line-clamp-2 flex-1">
                  {skill.description}
                </p>

                {/* 触发类型标签 */}
                <div className="mb-3">
                  <span className="px-2 py-1 bg-[#A855F7]/20 text-[#A855F7] text-xs rounded-full">
                    {skill.toolCallType}
                  </span>
                </div>

                {/* 操作按钮 */}
                <div className="flex gap-2">
                  <button
                    onClick={() => handleEdit(skill)}
                    className="flex-1 py-2 bg-white/5 border border-white/10 rounded-lg text-gray-300 hover:text-white hover:bg-white/10 transition-all text-sm"
                  >
                    编辑
                  </button>
                  <button
                    onClick={() => handleDelete(skill.id)}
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
        {skills.length === 0 && (
          <div className="text-center py-8 text-gray-500">
            <svg className="w-12 h-12 mx-auto mb-3 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
            <p className="text-sm">暂无 Skill 配置</p>
            <p className="text-xs mt-1">点击上方按钮添加</p>
          </div>
        )}
      </div>

      {/* Skill 配置弹窗 */}
      {isModalOpen && (
        <SkillConfigModal
          mode={editingSkill ? 'edit' : 'add'}
          config={editingSkill}
          onClose={() => {
            setIsModalOpen(false)
            setEditingSkill(null)
          }}
          onSave={handleSave}
        />
      )}
    </>
  )
}
