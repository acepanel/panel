import { useMemoizedFn } from 'ahooks'
import type { Handler } from 'mitt'
import { useEffect } from 'react'

import { bus, type BusEvents } from '@/utils/bus'

/** 订阅全局事件，隐藏的标签页不响应 */
export function useBus<K extends keyof BusEvents>(event: K, handler: Handler<BusEvents[K]>) {
  const listener = useMemoizedFn(handler)

  useEffect(() => {
    bus.on(event, listener)
    return () => bus.off(event, listener)
  }, [event, listener])
}
