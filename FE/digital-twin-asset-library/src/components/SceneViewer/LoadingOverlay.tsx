// 场景视图加载动画

'use client'

export function LoadingOverlay() {
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-[#1A1A2E]/90 backdrop-blur-sm z-10">
      <div className="flex flex-col items-center gap-4">
        {/* 旋转加载动画 */}
        <div className="relative w-16 h-16">
          <div className="absolute inset-0 rounded-full border-2 border-[#A855F7]/30"></div>
          <div className="absolute inset-0 rounded-full border-2 border-transparent border-t-[#A855F7] animate-spin"></div>
          <div className="absolute inset-2 rounded-full border-2 border-transparent border-t-[#EC4899] animate-spin" style={{ animationDirection: 'reverse', animationDuration: '0.8s' }}></div>
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-2xl">⚙️</span>
          </div>
        </div>
        
        {/* 加载文本 */}
        <div className="text-center">
          <p className="text-white font-medium mb-1">正在加载场景</p>
          <p className="text-gray-400 text-sm">正在初始化渲染引擎...</p>
        </div>
        
        {/* 进度点 */}
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-[#A855F7] animate-pulse"></div>
          <div className="w-2 h-2 rounded-full bg-[#A855F7] animate-pulse" style={{ animationDelay: '0.2s' }}></div>
          <div className="w-2 h-2 rounded-full bg-[#A855F7] animate-pulse" style={{ animationDelay: '0.4s' }}></div>
        </div>
      </div>
    </div>
  )
}
