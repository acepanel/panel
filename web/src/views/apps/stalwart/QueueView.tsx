import { Flex, Tag, Typography } from 'antd'
import { useState } from 'react'

import stalwart from '@/api/apps/stalwart'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { useResponsive } from '@/hooks/useResponsive'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

const queueKey = ['stalwart', 'queue']

const recipientStatus = (status: string) => {
  switch (status) {
    case 'completed':
      return { color: 'green', text: $gettext('Delivered') }
    case 'temporary_failure':
      return { color: 'orange', type: 'warning' as const, text: $gettext('Temporary Failure') }
    case 'permanent_failure':
      return { color: 'red', type: 'danger' as const, text: $gettext('Permanent Failure') }
    default:
      return { text: $gettext('Scheduled') }
  }
}

const addresses = ({ recipients }: any): string =>
  recipients.map(({ address }: any) => address).join(', ')

export default function QueueView() {
  const { isMobile } = useResponsive()
  const [keyword, setKeyword] = useState('')

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: [...queueKey, keyword],
    queryFn: (page, pageSize) => muteAlert(() => stalwart.queue(page, pageSize, keyword)),
  })

  const handleRetry = async (row: any) => {
    await stalwart.queueRetry(row.id)
    void queryClient.invalidateQueries({ queryKey: queueKey })
    message.success(`${$gettext('Retry scheduled')} - ${addresses(row)}`)
  }

  const handleDelete = async (id: string) => {
    await stalwart.queueDelete(id)
    void queryClient.invalidateQueries({ queryKey: queueKey })
    message.success($gettext('Deleted successfully'))
  }

  const sender: DataTableColumn<any> = {
    title: $gettext('Sender'),
    key: 'return_path',
    minWidth: 200,
    resizable: true,
    ellipsis: true,
    render: (_, row) => row.return_path || $gettext('(bounce)'),
  }
  const recipients: DataTableColumn<any> = {
    title: $gettext('Recipients'),
    key: 'recipients',
    minWidth: isMobile ? 260 : 320,
    resizable: true,
    render: (_, row) => <Recipients items={row.recipients} />,
  }
  const columns: DataTableColumn<any>[] = [
    // 手机上先看到投递结果和失败原因
    ...(isMobile ? [recipients, sender] : [sender, recipients]),
    {
      title: $gettext('Size'),
      key: 'size',
      width: 100,
      align: 'end',
      render: (_, row) => formatBytes(row.size),
    },
    {
      title: $gettext('Queued At'),
      key: 'created_at',
      width: 180,
      render: (_, row) => formatDateTime(row.created_at),
    },
    {
      title: $gettext('Next Retry'),
      key: 'next_retry',
      width: 180,
      render: (_, row) => (row.next_retry ? formatDateTime(row.next_retry) : '-'),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 170,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'retry', label: $gettext('Retry Now'), onClick: () => handleRetry(row) },
            deleteAction({
              content: (
                <>
                  <div className="mb-1 font-semibold break-all">{addresses(row)}</div>
                  {$gettext(
                    'Are you sure you want to delete this message from the queue? The sender will not be notified.',
                  )}
                </>
              ),
              onClick: () => handleDelete(row.id),
            }),
          ]}
        />
      ),
    },
  ]

  return (
    <>
      <Typography.Paragraph type="secondary">
        {$gettext(
          'Only messages waiting for delivery are listed here. Delivered mail leaves the queue immediately; failed recipients are retried automatically until they expire.',
        )}
      </Typography.Paragraph>
      <TableToolbar
        extra={
          <>
            <SearchInput
              placeholder={$gettext('Search sender or recipient')}
              onSearch={setKeyword}
            />
            <RefreshButton loading={loading} onClick={refresh} />
          </>
        }
      />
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

function Recipients({ items }: { items: any[] }) {
  return (
    <Flex vertical gap="small">
      {items.map(({ address, status, error, retry_count }) => {
        const { color, type, text } = recipientStatus(status)
        return (
          <div key={address}>
            <Flex wrap align="center" gap="small">
              <span className="min-w-0 break-all">{address}</span>
              <Tag color={color} className="shrink-0">
                {text}
              </Tag>
              {retry_count > 0 && (
                <Typography.Text type="secondary" className="shrink-0">
                  {$gettext('%{ count } retries', { count: String(retry_count) })}
                </Typography.Text>
              )}
            </Flex>
            {error && (
              <Typography.Text type={type} className="text-xs break-words">
                {error}
              </Typography.Text>
            )}
          </div>
        )
      })}
    </Flex>
  )
}
