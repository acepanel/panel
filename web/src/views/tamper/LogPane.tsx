import { Tag } from 'antd'

import tamper from '@/api/panel/tamper'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

export default function LogPane() {
  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: ['tamper', 'logs'],
    queryFn: (page, pageSize) => muteAlert(() => tamper.logs(page, pageSize)),
  })

  const handleClear = async () => {
    await tamper.clearLogs()
    void queryClient.invalidateQueries({ queryKey: ['tamper', 'logs'] })
    message.success($gettext('Cleared successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Time'),
      key: 'created_at',
      width: 170,
      render: (_, row) => formatDateTime(row.created_at),
    },
    {
      title: $gettext('Operation'),
      key: 'op',
      width: 110,
      render: (_, row) => <Tag>{row.op}</Tag>,
    },
    { title: $gettext('Path'), key: 'path', dataIndex: 'path', minWidth: 240, ellipsis: true },
    { title: $gettext('Process'), key: 'comm', dataIndex: 'comm', width: 140, ellipsis: true },
    { title: 'PID', key: 'pid', dataIndex: 'pid', width: 90 },
  ]

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        <ConfirmDialog
          type="danger"
          title={$gettext('Clear Logs')}
          content={$gettext('Are you sure to clear all interception logs?')}
          onConfirm={handleClear}
        >
          <AppButton danger>{$gettext('Clear Logs')}</AppButton>
        </ConfirmDialog>
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable
          rowKey="id"
          striped
          size="small"
          loading={loading}
          columns={columns}
          dataSource={items}
          pagination={pagination}
        />
      )}
    </>
  )
}
