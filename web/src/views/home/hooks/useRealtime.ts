import { keepPreviousData, useQuery } from '@tanstack/react-query'

import home from '@/api/panel/home'

import type { Realtime } from '../types'

export interface RealtimeSource {
  nets: string[]
  disks: string[]
  paused: boolean
}

/** 每 3 秒采样一次，页面不可见时停止，多处使用时共用一次请求 */
export function useRealtime({ nets, disks, paused }: RealtimeSource) {
  return useQuery<Realtime>({
    queryKey: ['home', 'current', nets, disks],
    queryFn: () => home.current(nets, disks),
    enabled: !paused,
    // 从未读到数据时停下，由用户重试
    refetchInterval: ({ state }) => (state.error && !state.data ? false : 3000),
    refetchOnWindowFocus: true,
    placeholderData: keepPreviousData,
  })
}
