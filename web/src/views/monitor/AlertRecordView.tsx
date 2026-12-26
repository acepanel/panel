import { Tag } from 'antd'

import alert from '@/api/panel/alert'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import StackedCell from '@/components/system/StackedCell'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import { metricText } from './metrics'

const listKey = ['alert', 'records']

export default function AlertRecordView() {
  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: listKey,
    queryFn: (page, pageSize) => muteAlert(() => alert.records(page, pageSize)),
  })

  const handleClear = async () => {
    await alert.clearRecords()
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Cleared successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Time'),
      key: 'created_at',
      width: 180,
      render: (_, row) => formatDateTime(row.created_at),
    },
    {
      title: $gettext('Rule'),
      key: 'rule_name',
      minWidth: 240,
      resizable: true,
      render: (_, row) => <StackedCell note={metricText(row)}>{row.rule_name}</StackedCell>,
    },
    {
      title: $gettext('Detail'),
      key: 'message',
      dataIndex: 'message',
      minWidth: 360,
      resizable: true,
      ellipsis: true,
    },
    {
      title: $gettext('Notified'),
      key: 'notified',
      width: 110,
      render: (_, row) =>
        row.notified ? (
          <Tag color="green">{$gettext('Sent')}</Tag>
        ) : (
          <Tag>{$gettext('Not sent')}</Tag>
        ),
    },
  ]

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        <ConfirmDialog
          type="danger"
          title={$gettext('Clear Records')}
          content={$gettext('Are you sure to clear all alert records?')}
          okText={$gettext('Clear')}
          onConfirm={handleClear}
        >
          <AppButton danger disabled={items.length === 0}>
            {$gettext('Clear Records')}
          </AppButton>
        </ConfirmDialog>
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
          pagination={pagination}
        />
      )}
    </>
  )
}
