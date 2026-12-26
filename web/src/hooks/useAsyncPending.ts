import { useRef, useState } from 'react'

import { isThenable } from '@/utils/common'

/** 包装可能返回 Promise 的处理函数，执行期间 pending 为 true，再次调用被忽略 */
export function useAsyncPending() {
  const [pending, setPending] = useState(false)
  const running = useRef(false)

  const run = async (handler: () => unknown) => {
    if (running.current) return
    const result = handler()
    if (!isThenable(result)) return
    running.current = true
    // 推迟到下一个宏任务，避免立即结束的操作闪烁
    const timer = setTimeout(() => setPending(true))
    try {
      await result
    } finally {
      clearTimeout(timer)
      running.current = false
      setPending(false)
    }
  }

  return [pending, run] as const
}
