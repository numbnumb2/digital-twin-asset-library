'use client'

import { useState, useEffect, useCallback } from 'react'

interface MonitoringData {
  timestamp: Date
  metrics: {
    name: string
    value: number
    unit: string
    trend: 'up' | 'down' | 'stable'
    status: 'normal' | 'warning' | 'critical'
  }[]
  alerts: {
    id: string
    type: 'info' | 'warning' | 'error'
    message: string
    timestamp: Date
  }[]
}

interface MonitoringPanelProps {
  sceneId: string
  isCollapsed?: boolean
  onToggleCollapse?: () => void
}

// 生成模拟监控数据
function generateMockData(): MonitoringData {
  const metrics = [
    { name: '设备在线率', value: 95 + Math.random() * 5, unit: '%', trend: 'stable' as const, status: 'normal' as const },
    { name: 'CPU 使用率', value: 30 + Math.random() * 40, unit: '%', trend: Math.random() > 0.5 ? 'up' as const : 'down' as const, status: (30 + Math.random() * 40) > 80 ? 'warning' as const : 'normal' as const },
    { name: '内存使用', value: 40 + Math.random() * 30, unit: '%', trend: Math.random() > 0.5 ? 'up' as const : 'down' as const, status: 'normal' as const },
    { name: '网络延迟', value: 5 + Math.random() * 20, unit: 'ms', trend: 'stable' as const, status: 'normal' as const },
    { name: '数据吞吐量', value: 100 + Math.random() * 900, unit: 'MB/s', trend: 'up' as const, status: 'normal' as const },
    { name: '错误率', value: Math.random() * 2, unit: '%', trend: 'down' as const, status: Math.random() > 0.95 ? 'warning' as const : 'normal' as const },
  ]

  const alerts = [
    { id: '1', type: 'info' as const, message: '数据同步完成', timestamp: new Date() },
    { id: '2', type: 'warning' as const, message: '设备 #12 温度偏高', timestamp: new Date(Date.now() - 60000) },
    { id: '3', type: 'info' as const, message: '自动备份已启动', timestamp: new Date(Date.now() - 120000) },
  ]

  return {
    timestamp: new Date(),
    metrics: metrics.map(m => ({
      ...m,
      value: Math.round(m.value * 10) / 10,
    })),
    alerts,
  }
}

export function MonitoringPanel({ sceneId, isCollapsed = false, onToggleCollapse }: MonitoringPanelProps) {
  const [data, setData] = useState<MonitoringData | null>(null)
  const [isAutoRefresh, setIsAutoRefresh] = useState(true)
  const [chartData, setChartData] = useState<{ time: string; value: number }[]>([])

  // 刷新数据
  const refreshData = useCallback(() => {
    const newData = generateMockData()
    setData(newData)
    
    // 更新图表数据
    setChartData(prev => {
      const newPoint = {
        time: new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        value: newData.metrics[0].value,
      }
      const updated = [...prev, newPoint]
      return updated.slice(-20) // 保留最近20个数据点
    })
  }, [])

  // 自动刷新
  useEffect(() => {
    refreshData()
    
    if (isAutoRefresh) {
      const interval = setInterval(refreshData, 3000)
      return () => clearInterval(interval)
    }
  }, [isAutoRefresh, refreshData])

  if (!data) return null

  return (
    <div className={`h-full flex flex-col bg-[#1A1A2E]/95 backdrop-blur-xl transition-all duration-300 ${isCollapsed ? 'w-12' : 'w-80'}`}>
      {/* Header */}
      <div className="p-4 border-b border-white/10 flex items-center justify-between">
        {!isCollapsed && (
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
            <h3 className="text-sm font-semibold text-white">实时监控</h3>
          </div>
        )}
        {onToggleCollapse && (
          <button
            onClick={onToggleCollapse}
            className="p-1 hover:bg-white/10 rounded transition-colors"
          >
            <svg className={`w-4 h-4 text-gray-400 transition-transform ${isCollapsed ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
            </svg>
          </button>
        )}
      </div>

      {isCollapsed ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* 自动刷新开关 */}
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-400">自动刷新</span>
            <button
              onClick={() => setIsAutoRefresh(!isAutoRefresh)}
              className={`w-10 h-5 rounded-full transition-colors ${isAutoRefresh ? 'bg-[#A855F7]' : 'bg-white/20'}`}
            >
              <div className={`w-4 h-4 bg-white rounded-full transition-transform ${isAutoRefresh ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </button>
          </div>

          {/* 关键指标 */}
          <div className="grid grid-cols-2 gap-2">
            {data.metrics.slice(0, 4).map((metric, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl border ${
                  metric.status === 'warning' 
                    ? 'bg-yellow-500/10 border-yellow-500/30' 
                    : metric.status === 'critical'
                    ? 'bg-red-500/10 border-red-500/30'
                    : 'bg-white/5 border-white/10'
                }`}
              >
                <p className="text-xs text-gray-400 mb-1">{metric.name}</p>
                <div className="flex items-end justify-between">
                  <span className={`text-lg font-semibold ${
                    metric.status === 'warning' ? 'text-yellow-400' : 
                    metric.status === 'critical' ? 'text-red-400' : 'text-white'
                  }`}>
                    {metric.value}
                  </span>
                  <span className="text-xs text-gray-500">{metric.unit}</span>
                </div>
                {/* 趋势指示器 */}
                <div className="mt-1 flex items-center gap-1">
                  {metric.trend === 'up' && (
                    <svg className="w-3 h-3 text-green-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                    </svg>
                  )}
                  {metric.trend === 'down' && (
                    <svg className="w-3 h-3 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  )}
                  {metric.trend === 'stable' && (
                    <svg className="w-3 h-3 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 12h14" />
                    </svg>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* 迷你图表 */}
          <div className="bg-white/5 border border-white/10 rounded-xl p-3">
            <p className="text-xs text-gray-400 mb-2">设备在线率趋势</p>
            <div className="h-16 flex items-end gap-0.5">
              {chartData.map((point, idx) => {
                const height = (point.value / 100) * 100
                return (
                  <div
                    key={idx}
                    className="flex-1 bg-gradient-to-t from-[#A855F7] to-[#EC4899] rounded-t opacity-80 hover:opacity-100 transition-opacity"
                    style={{ height: `${height}%` }}
                    title={`${point.time}: ${point.value}%`}
                  />
                )
              })}
            </div>
          </div>

          {/* 更多指标 */}
          <div className="space-y-2">
            <p className="text-xs text-gray-400">更多指标</p>
            {data.metrics.slice(4).map((metric, idx) => (
              <div key={idx} className="flex items-center justify-between p-2 bg-white/5 rounded-lg">
                <span className="text-sm text-gray-300">{metric.name}</span>
                <span className="text-sm text-white font-medium">
                  {metric.value} {metric.unit}
                </span>
              </div>
            ))}
          </div>

          {/* 告警信息 */}
          <div className="space-y-2">
            <p className="text-xs text-gray-400">最近告警</p>
            {data.alerts.map((alert) => (
              <div
                key={alert.id}
                className={`p-2 rounded-lg flex items-start gap-2 ${
                  alert.type === 'error' ? 'bg-red-500/10 border border-red-500/20' :
                  alert.type === 'warning' ? 'bg-yellow-500/10 border border-yellow-500/20' :
                  'bg-white/5 border border-white/10'
                }`}
              >
                <span className="text-sm">
                  {alert.type === 'error' ? '🔴' : alert.type === 'warning' ? '🟡' : '🔵'}
                </span>
                <div className="flex-1 min-w-0">
                  <p className={`text-xs ${
                    alert.type === 'error' ? 'text-red-300' :
                    alert.type === 'warning' ? 'text-yellow-300' : 'text-gray-300'
                  }`}>
                    {alert.message}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {alert.timestamp.toLocaleTimeString('zh-CN')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Footer */}
      {!isCollapsed && (
        <div className="p-3 border-t border-white/10 text-xs text-gray-500 text-center">
          最后更新: {data.timestamp.toLocaleTimeString('zh-CN')}
        </div>
      )}
    </div>
  )
}
