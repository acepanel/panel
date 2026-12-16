import type { DataTableSortState } from 'naive-ui'

/** 表头排序状态转为后端的 sort / order 参数 */
export function useRemoteSort() {
  const sortState = ref<DataTableSortState | null>(null)

  // naive-ui 取消排序时 order 为 false
  const sortParams = computed<{ sort?: string; order?: 'asc' | 'desc' }>(() => {
    const state = sortState.value
    if (!state?.order) return {}
    return { sort: String(state.columnKey), order: state.order === 'descend' ? 'desc' : 'asc' }
  })

  const sortOrderOf = (key: string) =>
    sortState.value?.columnKey === key ? sortState.value.order : false

  const handleSorterChange = (sorter: DataTableSortState | DataTableSortState[] | null) => {
    sortState.value = Array.isArray(sorter) ? (sorter[0] ?? null) : sorter
  }

  return { sortState, sortParams, sortOrderOf, handleSorterChange }
}
