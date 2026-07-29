/**
 * 节流函数 - 限制函数在指定时间间隔内只执行一次
 * @param fn 要节流的函数
 * @param delay 节流延迟时间（毫秒）
 * @returns 节流后的函数
 */
export function throttle<T extends (...args: unknown[]) => unknown>(
  fn: T,
  delay: number
): (...args: Parameters<T>) => void {
  let lastCall = 0
  let timeoutId: ReturnType<typeof setTimeout> | null = null

  return (...args: Parameters<T>) => {
    const now = Date.now()
    const timeSinceLastCall = now - lastCall

    // 如果距离上次调用时间超过 delay，立即执行
    if (timeSinceLastCall >= delay) {
      lastCall = now
      fn(...args)
    } else {
      // 否则设置定时器，确保在 delay 后执行最后一次调用
      if (timeoutId) {
        clearTimeout(timeoutId)
      }
      timeoutId = setTimeout(() => {
        lastCall = Date.now()
        fn(...args)
        timeoutId = null
      }, delay - timeSinceLastCall)
    }
  }
}
