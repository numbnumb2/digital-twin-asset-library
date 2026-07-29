// 场景控制按钮组

'use client'

interface SceneControlsProps {
  isFullscreen: boolean
  isConnected: boolean
  onToggleFullscreen: () => void
  onRefresh: () => void
  onZoomIn?: () => void
  onZoomOut?: () => void
  onResetView?: () => void
}

export function SceneControls({
  isFullscreen,
  isConnected,
  onToggleFullscreen,
  onRefresh,
  onZoomIn,
  onZoomOut,
  onResetView
}: SceneControlsProps) {
  return (
    <div className="flex items-center gap-2">
      {/* 缩放控制 */}
      {onZoomIn && onZoomOut && (
        <div className="flex items-center bg-white/5 border border-white/10 rounded-lg overflow-hidden">
          <button
            onClick={onZoomOut}
            className="p-2 hover:bg-white/10 transition-colors"
            aria-label="缩小"
          >
            <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
            </svg>
          </button>
          <button
            onClick={onResetView}
            className="p-2 hover:bg-white/10 transition-colors border-x border-white/10"
            aria-label="重置视图"
          >
            <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
            </svg>
          </button>
          <button
            onClick={onZoomIn}
            className="p-2 hover:bg-white/10 transition-colors"
            aria-label="放大"
          >
            <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>
      )}
      
      {/* 刷新按钮 */}
      <button
        onClick={onRefresh}
        disabled={!isConnected}
        className={`
          p-2 rounded-lg transition-all
          ${isConnected 
            ? 'bg-white/5 border border-white/10 hover:bg-white/10 text-gray-400 hover:text-white' 
            : 'bg-white/5 border border-white/5 text-gray-600 cursor-not-allowed'
          }
        `}
        aria-label="刷新连接"
      >
        <svg className={`w-4 h-4 ${!isConnected ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
        </svg>
      </button>
      
      {/* 全屏按钮 */}
      <button
        onClick={onToggleFullscreen}
        className="p-2 bg-white/5 border border-white/10 rounded-lg hover:bg-white/10 transition-colors"
        aria-label={isFullscreen ? '退出全屏' : '全屏显示'}
      >
        {isFullscreen ? (
          <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        ) : (
          <svg className="w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
          </svg>
        )}
      </button>
    </div>
  )
}
