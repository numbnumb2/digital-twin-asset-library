'use client'

import { useState, useEffect, useCallback, useRef } from 'react'

interface Tab {
  id: string
  label: string
  icon?: string
}

interface CollapsibleTabBarProps {
  tabs: Tab[]
  activeTab: string
  onTabChange: (tabId: string) => void
  scrollThreshold?: number
}

export function CollapsibleTabBar({
  tabs,
  activeTab,
  onTabChange,
  scrollThreshold = 200
}: CollapsibleTabBarProps) {
  // ========== 状态定义 ==========
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  
  // 用于防止展开后立即触发收缩的锁
  const expandLockRef = useRef(false)

  // 使用 ref 存储滚动相关数据
  const scrollStateRef = useRef({
    lastScrollY: 0,
    container: null as HTMLElement | null
  })

  // ========== 滚动处理核心逻辑 ==========
  const handleScrollLogic = useCallback((currentScrollY: number) => {
    const state = scrollStateRef.current
    const diff = currentScrollY - state.lastScrollY

    // 忽略微小滚动
    if (Math.abs(diff) < 5) return
    
    state.lastScrollY = currentScrollY

    // ========== 收缩逻辑 ==========
    // 向下滚动 + 超过阈值 → 立即收缩
    if (diff > 0 && currentScrollY > scrollThreshold && !isHovered) {
      // 如果展开了锁，不收缩
      if (!expandLockRef.current) {
        setIsCollapsed(true)
      }
    }

    // 滚动到顶部附近 → 立即展开
    if (currentScrollY <= scrollThreshold) {
      setIsCollapsed(false)
      expandLockRef.current = false
    }
  }, [scrollThreshold, isHovered])

  // 节流包装
  const rafRef = useRef<number | null>(null)
  const handleScrollThrottled = useCallback(() => {
    if (rafRef.current) return
    rafRef.current = requestAnimationFrame(() => {
      const container = scrollStateRef.current.container
      const currentScrollY = container ? container.scrollTop : window.scrollY
      handleScrollLogic(currentScrollY)
      rafRef.current = null
    })
  }, [handleScrollLogic])

  // ========== 查找滚动容器 ==========
  useEffect(() => {
    const findScrollContainer = () => {
      const selectors = ['.overflow-y-auto', '.overflow-auto']
      for (const selector of selectors) {
        const containers = document.querySelectorAll(selector)
        for (const container of containers) {
          const el = container as HTMLElement
          if (el.scrollHeight > el.clientHeight + 100) {
            return el
          }
        }
      }
      return null
    }

    const timer = setTimeout(() => {
      const container = findScrollContainer()
      scrollStateRef.current.container = container
      scrollStateRef.current.lastScrollY = container ? container.scrollTop : window.scrollY

      if (container) {
        container.addEventListener('scroll', handleScrollThrottled, { passive: true })
      } else {
        window.addEventListener('scroll', handleScrollThrottled, { passive: true })
      }
    }, 100)

    return () => {
      clearTimeout(timer)
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current)
      }
      const container = scrollStateRef.current.container
      if (container) {
        container.removeEventListener('scroll', handleScrollThrottled)
      }
      window.removeEventListener('scroll', handleScrollThrottled)
    }
  }, [handleScrollThrottled])

  // ========== 悬停处理 ==========
  const handleMouseEnter = useCallback(() => {
    setIsHovered(true)
    setIsCollapsed(false)
    // 设置展开锁，防止鼠标离开后立即收缩
    expandLockRef.current = true
  }, [])

  const handleMouseLeave = useCallback(() => {
    setIsHovered(false)
    // 延迟收缩，给用户时间
    setTimeout(() => {
      const container = scrollStateRef.current.container
      const currentScrollY = container ? container.scrollTop : window.scrollY
      if (currentScrollY > scrollThreshold) {
        setIsCollapsed(true)
        expandLockRef.current = false
      }
    }, 300)
  }, [scrollThreshold])

  // ========== 渲染 ==========
  const showCollapsed = isCollapsed && !isHovered

  return (
    <div
      className={`
        sticky top-0 z-30
        flex justify-center
        ${showCollapsed ? 'pt-4 pb-3' : 'py-4'}
      `}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* 主容器 */}
      <div
        className={`
          relative
          flex items-center justify-center
          rounded-full
          ${showCollapsed
            ? 'w-28 h-2.5 bg-white/80 shadow-lg shadow-white/20'
            : 'w-auto px-2 py-1.5 bg-white/5 backdrop-blur-md border border-white/10'
          }
        `}
      >
        {/* Tab 按钮容器 - 展开时显示 */}
        {!showCollapsed && (
          <div className="flex items-center gap-1">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`
                  px-4 py-1.5 rounded-full text-sm font-medium
                  transition-all duration-200 ease-out
                  whitespace-nowrap cursor-pointer
                  ${activeTab === tab.id
                    ? 'bg-white/15 text-white border border-white/30 shadow-sm'
                    : 'text-gray-400 hover:text-white hover:bg-white/10 border border-transparent'
                  }
                `}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 收缩状态时的悬停检测区域 */}
      {showCollapsed && (
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-8 cursor-pointer"
          onMouseEnter={handleMouseEnter}
        />
      )}
    </div>
  )
}
