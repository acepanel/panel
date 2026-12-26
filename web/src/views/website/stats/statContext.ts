import { createContext } from 'react'

export type TimePreset = 'today' | 'yesterday' | '7d' | '30d' | 'custom'

interface StatContextValue {
  /** YYYY-MM-DD，含首尾两天 */
  dateRange: { start: string; end: string }
  /** 只选了今天，数据还不完整 */
  isToday: boolean
  /** 逗号分隔的网站名，空为全部 */
  sites: string
  activePreset: TimePreset
  /** 每次刷新加一 */
  refreshKey: number
  /** 网站选项随概览接口返回 */
  setSiteOptions: (options: { label: string; value: string }[]) => void
  /** 错误列表筛选的状态码，0 为全部 */
  errorStatus: number
  setErrorStatus: (status: number) => void
  /** 切到错误列表，时间范围不变，不传 site 时沿用已选网站 */
  openErrors: (filter?: { site?: string; status?: number }) => void
}

/** 由 StatsView 提供 */
export const StatContext = createContext<StatContextValue>(undefined!)
