import type { DataTableSortState } from 'naive-ui'

/**
 * 远程排序：记录表头的排序状态，并换算成后端的 sort / order 参数
 */
export function useRemoteSort() {
  const sortState = ref<DataTableSortState | null>(null)

  // 取消排序时 naive-ui 仍保留 columnKey，只把 order 置为 false，要按 order 判断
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
