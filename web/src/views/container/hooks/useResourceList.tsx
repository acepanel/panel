import type { QueryKey } from '@tanstack/react-query'
import { Flex } from 'antd'

import { deleteAction } from '@/components/system/deleteAction'
import type { RowAction } from '@/components/system/RowActions'
import { useBulkDelete } from '@/hooks/useBulkDelete'
import { usePagedTable } from '@/hooks/usePagedTable'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

interface ResourceListOptions {
  queryKey: QueryKey
  fetch: (page: number, pageSize: number) => Promise<any>
  /** 按行键删除 */
  remove: (key: string) => Promise<unknown>
  /** 随删除一并丢失的内容，传入时确认前须等待 */
  deleteNote?: string
}

/** 编排、镜像、网络、卷共用的列表与删除 */
export function useResourceList({ queryKey, fetch, remove, deleteNote }: ResourceListOptions) {
  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey,
    queryFn: (page, pageSize) => muteAlert(() => fetch(page, pageSize)),
  })
  const { count, rowSelection, unselect, bulkDelete } = useBulkDelete<string>({ remove, queryKey })
  const countdown = deleteNote ? 5 : 0

  const handleDelete = async (key: string) => {
    await remove(key)
    unselect(key)
    void queryClient.invalidateQueries({ queryKey })
    message.success($gettext('Deleted successfully'))
  }

  const toDeleteAction = (key: string, name: string): RowAction =>
    deleteAction({
      content: (
        <Flex vertical gap="small" className="wrap-anywhere">
          <span>{$gettext('Are you sure you want to delete %{ name }?', { name })}</span>
          {deleteNote && <span>{deleteNote}</span>}
        </Flex>
      ),
      countdown,
      onClick: () => handleDelete(key),
    })

  return {
    items,
    error,
    refreshProps: { loading, onClick: refresh },
    tableProps: {
      dataSource: items,
      loading,
      error,
      onRetry: refresh,
      pagination,
      rowSelection,
    },
    bulkDeleteProps: {
      count,
      countdown,
      content: [$gettext('Are you sure you want to delete %{count} items?', { count }), deleteNote]
        .filter(Boolean)
        .join(' '),
      onConfirm: bulkDelete,
    },
    deleteAction: toDeleteAction,
  }
}
