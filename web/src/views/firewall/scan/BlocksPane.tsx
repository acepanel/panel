import { Tag } from 'antd'
import { useState } from 'react'

import firewall from '@/api/panel/firewall'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import RowActions from '@/components/system/RowActions'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

const blocksKey = ['firewall', 'scanBlocks']

export default function BlocksPane() {
  const [keyword, setKeyword] = useState('')
  const [selectedIPs, setSelectedIPs] = useState<string[]>([])

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: [...blocksKey, keyword],
    queryFn: (page, pageSize) => muteAlert(() => firewall.scanBlocks(page, pageSize, keyword)),
    pageSizes: [20, 50, 100],
  })

  const handleUnblock = async (ips: string[]) => {
    await firewall.scanUnblock(ips)
    setSelectedIPs((prev) => prev.filter((ip) => !ips.includes(ip)))
    void queryClient.invalidateQueries({ queryKey: blocksKey })
    message.success($gettext('Unblocked successfully'))
  }

  const handleClear = async () => {
    await firewall.scanClearBlocks()
    setSelectedIPs([])
    void queryClient.invalidateQueries({ queryKey: blocksKey })
    message.success($gettext('Cleared successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    { title: $gettext('IP Address'), key: 'ip', dataIndex: 'ip', minWidth: 160 },
    {
      title: $gettext('Direction'),
      key: 'outbound',
      width: 190,
      render: (_, row) => (
        <Tag>{row.outbound ? $gettext('Inbound & Outbound') : $gettext('Inbound')}</Tag>
      ),
    },
    {
      title: $gettext('Blocked At'),
      key: 'created_at',
      width: 180,
      render: (_, row) => formatDateTime(row.created_at),
    },
    {
      title: $gettext('Expires At'),
      key: 'expires_at',
      width: 180,
      render: (_, row) =>
        row.expires_at > 0 ? formatDateTime(row.expires_at * 1000) : $gettext('Permanent'),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 145,
      render: (_, row) => (
        <RowActions
          actions={[
            {
              key: 'unblock',
              label: $gettext('Unblock'),
              confirm: {
                title: $gettext('Unblock IP'),
                content: $gettext('Unblock %{ ip }?', { ip: row.ip }),
              },
              onClick: () => handleUnblock([row.ip]),
            },
          ]}
        />
      ),
    },
  ]

  return (
    <>
      <TableToolbar
        extra={<SearchInput placeholder={$gettext('Search IP')} onSearch={setKeyword} />}
      >
        <ConfirmDialog
          content={$gettext('Are you sure you want to unblock the selected IPs?')}
          onConfirm={() => handleUnblock(selectedIPs)}
        >
          <AppButton disabled={selectedIPs.length === 0}>
            {selectedIPs.length > 0
              ? `${$gettext('Unblock')} (${selectedIPs.length})`
              : $gettext('Unblock')}
          </AppButton>
        </ConfirmDialog>
        <ConfirmDialog
          type="danger"
          content={$gettext('Are you sure you want to clear all blocked IPs?')}
          onConfirm={handleClear}
        >
          <AppButton danger>{$gettext('Clear All')}</AppButton>
        </ConfirmDialog>
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable
          rowKey="ip"
          striped
          loading={loading}
          columns={columns}
          dataSource={items}
          rowSelection={{
            selectedRowKeys: selectedIPs,
            preserveSelectedRowKeys: true,
            fixed: true,
            onChange: (keys) => setSelectedIPs(keys as string[]),
          }}
          pagination={pagination}
        />
      )}
    </>
  )
}
