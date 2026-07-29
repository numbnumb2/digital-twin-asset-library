'use client'

import { QuickAction } from '@/data/mockScenes'

interface QuickActionsPanelProps {
  actions?: QuickAction[]
  onActionClick?: (action: QuickAction) => void
}

const defaultActions: QuickAction[] = [
  {
    id: 'qa-1',
    title: '继续上次场景',
    description: '智能仓储中心 - 未完成',
    icon: '🔄',
    type: 'recent'
  },
  {
    id: 'qa-2',
    title: '快速创建场景',
    description: '从模板开始',
    icon: '⚡',
    type: 'template'
  },
  {
    id: 'qa-3',
    title: '场景设计教程',
    description: '学习最佳实践',
    icon: '📚',
    type: 'tutorial'
  }
]

export function QuickActionsPanel({ actions = defaultActions, onActionClick }: QuickActionsPanelProps) {
  return (
    <div className="h-full flex flex-col">
      {/* 标题 */}
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-white text-sm font-medium">快速操作</h3>
        <span className="text-xs text-gray-500">Quick Actions</span>
      </div>

      {/* 操作列表 */}
      <div className="space-y-2 mb-6">
        {actions.map((action) => (
          <button
            key={action.id}
            onClick={() => onActionClick?.(action)}
            className="w-full p-3 bg-[#1A1A2E]/60 backdrop-blur-sm border border-white/5 rounded-xl hover:border-white/20 hover:bg-[#1A1A2E]/80 transition-all text-left group"
          >
            <div className="flex items-center gap-3">
              <span className="text-xl group-hover:scale-110 transition-transform">{action.icon}</span>
              <div className="flex-1 min-w-0">
                <div className="text-white text-sm font-medium truncate group-hover:text-[#A855F7] transition-colors">
                  {action.title}
                </div>
                <div className="text-gray-500 text-xs truncate">{action.description}</div>
              </div>
              <svg 
                className="w-4 h-4 text-gray-500 group-hover:text-white group-hover:translate-x-1 transition-all" 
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

      {/* 最近生成的场景 */}
      <div className="flex-1">
        <div className="flex items-center justify-between mb-3">
          <h4 className="text-gray-400 text-xs font-medium">最近生成</h4>
          <button className="text-[#A855F7] text-xs hover:underline">查看全部</button>
        </div>
        
        <div className="space-y-2">
          {[
            { name: '智能车间布局', time: '2小时前', icon: '🏭' },
            { name: 'AGV路径规划', time: '昨天', icon: '🚗' },
            { name: '仓储系统设计', time: '3天前', icon: '📦' }
          ].map((item, index) => (
            <div 
              key={index}
              className="flex items-center gap-3 p-2 rounded-lg hover:bg-white/5 transition-colors cursor-pointer group"
            >
              <span className="text-lg">{item.icon}</span>
              <div className="flex-1 min-w-0">
                <div className="text-gray-300 text-xs truncate group-hover:text-white transition-colors">
                  {item.name}
                </div>
                <div className="text-gray-600 text-[10px]">{item.time}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 底部提示 */}
      <div className="mt-4 p-3 bg-gradient-to-r from-[#A855F7]/10 to-[#EC4899]/10 rounded-xl border border-[#A855F7]/20">
        <div className="flex items-center gap-2 mb-1">
          <span className="text-sm">💡</span>
          <span className="text-white text-xs font-medium">提示</span>
        </div>
        <p className="text-gray-400 text-[10px] leading-relaxed">
          使用 Scene Design 模式可以快速生成复杂的工业场景布局
        </p>
      </div>
    </div>
  )
}
