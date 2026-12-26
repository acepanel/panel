import { Badge } from 'antd'
import { useState } from 'react'

import task from '@/api/panel/task'
import RealtimeLogModal from '@/components/common/RealtimeLogModal'
import BulkDeleteButton from '@/components/system/BulkDeleteButton'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { useBulkDelete } from '@/hooks/useBulkDelete'
import { usePagedTable } from '@/hooks/usePagedTable'
import type { QueueTaskStatus } from '@/stores'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import { taskStatusMeta } from '@/utils/task'

const listKey = ['task', 'list']

const isActive = (row: any) => row.status === 'waiting' || row.status === 'running'

export default function TaskView() {
  const [logOpen, setLogOpen] = useState(false)
  const [logTask, setLogTask] = useState({ name: '', path: '' })

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: listKey,
    queryFn: (page, pageSize) => muteAlert(() => task.list(page, pageSize)),
  })
  const { count, unselect, rowSelection, bulkDelete } = useBulkDelete<number>({
    remove: (id) => task.delete(id),
    queryKey: listKey,
  })

  const statusMeta = taskStatusMeta()

  const handleLog = (row: any) => {
    setLogTask({ name: row.name, path: row.log })
    setLogOpen(true)
  }

  const handleCancel = async (id: number) => {
    await task.cancel(id)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Canceled successfully'))
  }

  const handleDelete = async (id: number) => {
    await task.delete(id)
    unselect(id)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Task Name'),
      key: 'name',
      minWidth: 160,
      resizable: true,
      ellipsis: true,
      render: (_, row) => (row.log ? <a onClick={() => handleLog(row)}>{row.name}</a> : row.name),
    },
    {
      title: $gettext('Status'),
      key: 'status',
      width: 120,
      render: (_, row) => <Badge {...statusMeta[row.status as QueueTaskStatus]} />,
    },
    {
      title: $gettext('Creation Time'),
      key: 'created_at',
      width: 200,
      ellipsis: true,
      render: (_, row) => formatDateTime(row.created_at),
    },
    {
      title: $gettext('Completion Time'),
      key: 'updated_at',
      width: 200,
      ellipsis: true,
      render: (_, row) => (isActive(row) ? '-' : formatDateTime(row.updated_at)),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 160,
      render: (_, row) => (
        <RowActions
          actions={[
            row.log && {
              key: 'log',
              label: $gettext('Logs'),
              onClick: () => handleLog(row),
            },
            isActive(row)
              ? {
                  key: 'cancel',
                  label: $gettext('Cancel'),
                  danger: true,
                  confirm: {
                    type: 'danger',
                    title: $gettext('Cancel Task'),
                    content: $gettext('Are you sure you want to cancel task %{ name }?', {
                      name: row.name,
                    }),
                  },
                  onClick: () => handleCancel(row.id),
                }
              : deleteAction({ name: row.name, onClick: () => handleDelete(row.id) }),
          ]}
        />
      ),
    },
  ]

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        <BulkDeleteButton count={count} onConfirm={bulkDelete} />
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable
          rowKey="id"
          striped
          loading={loading}
          columns={columns}
          dataSource={items}
          rowSelection={{
            ...rowSelection,
            // 等待中和运行中的任务要先取消才能删除
            getCheckboxProps: (row) => ({ disabled: isActive(row) }),
          }}
          pagination={pagination}
        />
      )}
      <RealtimeLogModal {...logTask} open={logOpen} onOpenChange={setLogOpen} clearable />
    </>
  )
}
