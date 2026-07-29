'use client'

interface ChatExample {
  id: string
  icon: string
  title: string
  description: string
  prompt: string
  category: 'generate' | 'scene' | 'code' | 'support'
}

const chatExamples: ChatExample[] = [
  {
    id: '1',
    icon: '🤖',
    title: '生成机器人',
    description: '创建一个工业机器人模型',
    prompt: '请帮我生成一个6轴工业机器人模型，用于智能制造产线',
    category: 'generate'
  },
  {
    id: '2',
    icon: '🏭',
    title: '智能制造车间',
    description: '设计完整的智能车间场景',
    prompt: '帮我设计一个智能制造车间场景，包含机器人、传送带和工作站',
    category: 'scene'
  },
  {
    id: '3',
    icon: '📦',
    title: '仓储物流场景',
    description: '创建自动化仓储场景',
    prompt: '请生成一个自动化仓储物流场景，包含货架、AGV小车和分拣系统',
    category: 'scene'
  },
  {
    id: '4',
    icon: '⚡',
    title: '能源管理',
    description: '设计能源监控场景',
    prompt: '帮我创建一个能源管理中心场景，展示电力监控和设备状态',
    category: 'scene'
  },
  {
    id: '5',
    icon: '🔧',
    title: '传送带系统',
    description: '生成传送带3D模型',
    prompt: '请生成一个工业传送带模型，长度5米，带有传感器检测点',
    category: 'generate'
  },
  {
    id: '6',
    icon: '💻',
    title: 'AGV小车',
    description: '创建AGV运输设备',
    prompt: '帮我生成一个AGV自动导引车模型，用于工厂物流运输',
    category: 'generate'
  },
  {
    id: '7',
    icon: '📊',
    title: '数据可视化',
    description: '场景数据展示方案',
    prompt: '如何在数字孪生场景中实现实时数据可视化展示？',
    category: 'support'
  },
  {
    id: '8',
    icon: '🔌',
    title: '设备接入',
    description: 'IoT设备连接指南',
    prompt: '如何将真实工业设备数据接入到数字孪生系统中？',
    category: 'support'
  }
]

interface ChatExamplesProps {
  onExampleClick: (prompt: string) => void
}

export function ChatExamples({ onExampleClick }: ChatExamplesProps) {
  const getCategoryStyle = (category: ChatExample['category']) => {
    switch (category) {
      case 'generate':
        return 'border-purple-500/30 hover:border-purple-400 hover:shadow-purple-500/20'
      case 'scene':
        return 'border-pink-500/30 hover:border-pink-400 hover:shadow-pink-500/20'
      case 'code':
        return 'border-violet-500/30 hover:border-violet-400 hover:shadow-violet-500/20'
      case 'support':
        return 'border-fuchsia-500/30 hover:border-fuchsia-400 hover:shadow-fuchsia-500/20'
      default:
        return 'border-gray-500/30 hover:border-gray-400'
    }
  }

  return (
    <div className="h-full flex flex-col bg-[#252530] border-r border-white/10">
      {/* Header */}
      <div className="p-4 border-b border-white/10">
        <h3 className="text-lg font-semibold text-white flex items-center gap-2">
          <span className="text-xl">💡</span>
          聊天示例
        </h3>
        <p className="text-xs text-gray-400 mt-1">点击示例快速开始对话</p>
      </div>

      {/* Examples Grid */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {chatExamples.map((example) => (
          <button
            key={example.id}
            onClick={() => onExampleClick(example.prompt)}
            className={`w-full text-left p-3 rounded-xl bg-[#1A1A2E]/50 border transition-all duration-200 hover:scale-[1.02] hover:shadow-lg group ${getCategoryStyle(example.category)}`}
          >
            <div className="flex items-start gap-3">
              <span className="text-2xl group-hover:scale-110 transition-transform duration-200">
                {example.icon}
              </span>
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-medium text-white truncate">
                  {example.title}
                </h4>
                <p className="text-xs text-gray-400 mt-0.5 line-clamp-2">
                  {example.description}
                </p>
              </div>
              <svg 
                className="w-4 h-4 text-gray-500 group-hover:text-[#A855F7] group-hover:translate-x-0.5 transition-all duration-200 flex-shrink-0 mt-1" 
                fill="none" 
                stroke="currentColor" 
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
              </svg>
            </div>
          </button>
        ))}
      </div>

      {/* Footer */}
      <div className="p-3 border-t border-white/10">
        <div className="flex items-center gap-2 text-xs text-gray-400">
          <div className="w-2 h-2 rounded-full bg-gradient-to-r from-[#A855F7] to-[#EC4899] animate-pulse" />
          <span>AI助手在线中</span>
        </div>
      </div>
    </div>
  )
}
