import { hashKey, keepPreviousData, useQuery, type QueryKey } from '@tanstack/react-query'
import { useState } from 'react'

import { usePageSize } from '@/hooks/usePageSize'
import { useTablePagination } from '@/hooks/useTablePagination'

interface Paged<Row> {
  total: number
  items: Row[] | null
}

interface PagedTableOptions<Row, Data extends Paged<Row>> {
  /** 页码以外的全部参数，变化时回到第一页 */
  queryKey: QueryKey
  queryFn: (page: number, pageSize: number) => Promise<Data>
  enabled?: boolean
  /** 用户改过后以记住的为准 */
  defaultPageSize?: number
  pageSizes?: number[]
}

/** 分页列表，后端返回 { total, items }。每页条数按 queryKey 前两段记住 */
export function usePagedTable<
  Row = any,
  Data extends Paged<Row> = Paged<Row> & Record<string, any>,
>({ queryKey, queryFn, enabled, defaultPageSize = 20, pageSizes }: PagedTableOptions<Row, Data>) {
  const scope = hashKey(queryKey)
  const [pageSize, setPageSize] = usePageSize(queryKey.slice(0, 2).join('/'), defaultPageSize)
  const [{ page, scope: pageScope }, setPaging] = useState({ scope, page: 1 })

  const { data, error, isFetching, isPlaceholderData, refetch } = useQuery({
    queryKey: [...queryKey, page, pageSize],
    queryFn: () => queryFn(page, pageSize),
    placeholderData: keepPreviousData,
    // 切回页面时先显示上次的数据
    gcTime: 5 * 60_000,
    enabled,
  })

  const total = data?.total ?? 0
  const items = data?.items ?? []
  const lastPage = Math.max(1, Math.ceil(total / pageSize))
  if (pageScope !== scope) setPaging({ scope, page: 1 })
  // 末页删空后退到新的末页
  else if (data && !isPlaceholderData && page > lastPage) setPaging({ scope, page: lastPage })

  const pagination = useTablePagination({
    page,
    pageSize,
    total,
    pageSizes,
    onChange: (page, size) => {
      setPageSize(size)
      setPaging({ scope, page })
    },
  })

  const refresh = () => refetch()

  return {
    /** 接口的完整返回，用于取 items 以外的字段 */
    data,
    // 改小每页条数时，过渡用的旧数据会多于一页，不分页的接口没有 total
    items: isPlaceholderData && total > pageSize ? items.slice(0, pageSize) : items,
    total,
    page,
    pageSize,
    loading: isFetching,
    error,
    pagination,
    refresh,
    /** 回到第一页重新加载 */
    reload: () => (page === 1 ? refresh() : setPaging({ scope, page: 1 })),
  }
}
