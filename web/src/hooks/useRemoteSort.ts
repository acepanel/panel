import type { TableProps } from 'antd'
import { useState } from 'react'

type SortOrder = 'ascend' | 'descend'

interface Sorter {
  key: string
  order: SortOrder
}

/** 表头排序状态转为后端的 sort / order 参数，initial 为初始排序 */
export function useRemoteSort(initial?: Sorter) {
  const [sorter, setSorter] = useState(initial)

  const sortParams: { sort?: string; order?: 'asc' | 'desc' } = sorter
    ? { sort: sorter.key, order: sorter.order === 'descend' ? 'desc' : 'asc' }
    : {}

  const sortOrderOf = (key: string) => (sorter?.key === key ? sorter.order : null)

  const handleTableChange: TableProps<any>['onChange'] = (_pagination, _filters, result, extra) => {
    if (extra.action !== 'sort') return
    const { columnKey, order } = [result].flat()[0]!
    setSorter(order ? { key: String(columnKey), order } : undefined)
  }

  return { sortParams, sortOrderOf, handleTableChange }
}
