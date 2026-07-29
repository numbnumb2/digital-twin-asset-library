'use client'

interface SceneFilterSidebarProps {
  filters: {
    status: string
    type: string[]
    timeRange: string
    searchQuery: string
  }
  onFilterChange: (filters: any) => void
  stats: {
    total: number
    running: number
    idle: number
    maintenance: number
    offline: number
  }
  onClose: () => void
}

export function SceneFilterSidebar({ filters, onFilterChange, stats, onClose }: SceneFilterSidebarProps) {
  const statusOptions = [
    { value: 'all', label: '全部', count: stats.total, color: 'gray' },
    { value: 'running', label: '运行中', count: stats.running, color: 'green' },
    { value: 'idle', label: '空闲', count: stats.idle, color: 'blue' },
    { value: 'maintenance', label: '维护中', count: stats.maintenance, color: 'yellow' },
    { value: 'offline', label: '离线', count: stats.offline, color: 'red' },
  ]

  const typeOptions = [
    '仓储物流',
    '生产制造',
    '能源管理',
    '港口运输',
    '智能工厂',
    '食品加工',
  ]

  const timeRangeOptions = [
    { value: 'all', label: '全部时间' },
    { value: 'today', label: '今天' },
    { value: 'week', label: '本周' },
    { value: 'month', label: '本月' },
  ]

  const handleStatusChange = (status: string) => {
    onFilterChange({ ...filters, status })
  }

  const handleTypeToggle = (type: string) => {
    const newTypes = filters.type.includes(type)
      ? filters.type.filter(t => t !== type)
      : [...filters.type, type]
    onFilterChange({ ...filters, type: newTypes })
  }

  const handleTimeRangeChange = (timeRange: string) => {
    onFilterChange({ ...filters, timeRange })
  }

  const handleReset = () => {
    onFilterChange({
      status: 'all',
      type: [],
      timeRange: 'all',
      searchQuery: ''
    })
  }

  return (
    <div className="w-56 shrink-0">
      <div className="bg-[#1A1A2E]/60 backdrop-blur-xl border border-white/10 rounded-2xl p-5 sticky top-6 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <svg className="w-4 h-4 text-[#A855F7]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 4a1 1 0 011-1h16a1 1 0 011 1v2.586a1 1 0 01-.293.707l-6.414 6.414a1 1 0 00-.293.707V17l-4 4v-6.586a1 1 0 00-.293-.707L3.293 7.293A1 1 0 013 6.586V4z" />
            </svg>
            筛选
          </h3>
          <button
            onClick={onClose}
            className="p-1 hover:bg-white/10 rounded-lg transition-colors"
          >
            <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="space-y-6">
          {/* 状态筛选 */}
          <div>
            <label className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-3 block">
              状态
            </label>
            <div className="space-y-2">
              {statusOptions.map(option => (
                <button
                  key={option.value}
                  onClick={() => handleStatusChange(option.value)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-all ${
                    filters.status === option.value
                      ? 'bg-[#A855F7]/20 text-white border border-[#A855F7]/50'
                      : 'bg-white/5 text-gray-300 border border-white/10 hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${
                      option.color === 'green' ? 'bg-green-400' :
                      option.color === 'blue' ? 'bg-blue-400' :
                      option.color === 'yellow' ? 'bg-yellow-400' :
                      option.color === 'red' ? 'bg-red-400' :
                      'bg-gray-400'
                    }`}></span>
                    <span>{option.label}</span>
                  </div>
                  <span className="text-xs text-gray-500">{option.count}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 类型筛选 */}
          <div>
            <label className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-3 block">
              类型
            </label>
            <div className="space-y-2">
              {typeOptions.map(type => (
                <button
                  key={type}
                  onClick={() => handleTypeToggle(type)}
                  className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-all ${
                    filters.type.includes(type)
                      ? 'bg-[#A855F7]/20 text-white border border-[#A855F7]/50'
                      : 'bg-white/5 text-gray-300 border border-white/10 hover:border-white/20'
                  }`}
                >
                  <span className={`w-4 h-4 rounded border-2 flex items-center justify-center ${
                    filters.type.includes(type)
                      ? 'border-[#A855F7] bg-[#A855F7]'
                      : 'border-gray-600'
                  }`}>
                    {filters.type.includes(type) && (
                      <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </span>
                  <span>{type}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 时间筛选 */}
          <div>
            <label className="text-xs font-medium text-gray-400 uppercase tracking-wide mb-3 block">
              时间
            </label>
            <div className="space-y-2">
              {timeRangeOptions.map(option => (
                <button
                  key={option.value}
                  onClick={() => handleTimeRangeChange(option.value)}
                  className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-all ${
                    filters.timeRange === option.value
                      ? 'bg-[#A855F7]/20 text-white border border-[#A855F7]/50'
                      : 'bg-white/5 text-gray-300 border border-white/10 hover:border-white/20'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${
                    filters.timeRange === option.value ? 'bg-[#A855F7]' : 'bg-transparent'
                  }`}></span>
                  <span>{option.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* 重置按钮 */}
          <button
            onClick={handleReset}
            className="w-full py-2 bg-white/5 border border-white/10 rounded-lg text-gray-300 hover:bg-white/10 hover:text-white text-sm transition-all"
          >
            重置筛选
          </button>
        </div>
      </div>
    </div>
  )
}
