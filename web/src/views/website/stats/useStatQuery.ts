import type { QueryKey } from '@tanstack/react-query'
import { useContext } from 'react'

import { usePagedTable } from '@/hooks/usePagedTable'
import { muteAlert } from '@/utils/http'

import { StatContext } from './statContext'

interface StatQueryParams {
  start: string
  end: string
  sites: string
  page: number
  limit: number
}

interface StatQueryOptions {
  /** 接口方法名与筛选条件以外的参数，变化时回到第一页 */
  queryKey: QueryKey
  queryFn: (params: StatQueryParams) => Promise<any>
}

/** 统计标签页取数，筛选条件或刷新变化时回到第一页重新请求。失败时不弹提示，由标签页显示 */
export function useStatQuery({ queryKey, queryFn }: StatQueryOptions) {
  const { dateRange, sites, refreshKey } = useContext(StatContext)
  const { start, end } = dateRange

  const { loading, data, items, total, error, pagination, refresh } = usePagedTable({
    queryKey: ['website', ...queryKey, start, end, sites, refreshKey],
    queryFn: (page, limit) => muteAlert(() => queryFn({ start, end, sites, page, limit })),
    defaultPageSize: 50,
    pageSizes: [20, 50, 100],
  })

  return {
    loading,
    data,
    items,
    error,
    refresh,
    pagination,
    /** 接口不支持排序，全部数据都在当前页时才能在本地排序 */
    sortable: total <= items.length,
  }
}
