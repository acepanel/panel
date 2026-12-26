import { PlusOutlined } from '@ant-design/icons'
import { Button, Flex, Tag, Tooltip } from 'antd'
import { useState } from 'react'

import firewall from '@/api/panel/firewall'
import CronPreview from '@/components/common/CronPreview'
import AppSwitch from '@/components/system/AppSwitch'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import StackedCell from '@/components/system/StackedCell'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import SubscriptionModal from './SubscriptionModal'

const listKey = ['firewall', 'subscriptions']

export default function SubscriptionView() {
  const [modalOpen, setModalOpen] = useState(false)
  // 空表示创建
  const [editing, setEditing] = useState<any>()

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: listKey,
    queryFn: (page, pageSize) => muteAlert(() => firewall.subscriptions(page, pageSize)),
  })

  const openModal = (subscription?: any) => {
    setEditing(subscription)
    setModalOpen(true)
  }

  // 失败原因记录在订阅上，失败时也要刷新
  const submit = async (request: Promise<unknown>, successText: string) => {
    try {
      await request
      message.success(successText)
    } finally {
      await queryClient.invalidateQueries({ queryKey: listKey })
    }
  }

  const handleStatus = (row: any, status: boolean) => {
    const { name, type, url, schedule } = row
    return submit(
      firewall.updateSubscription(row.id, { name, type, url, schedule, status }),
      $gettext('Saved successfully'),
    )
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: 160,
      resizable: true,
      render: (_, row) => (
        <StackedCell note={row.url} onClick={() => openModal(row)}>
          {row.name}
        </StackedCell>
      ),
    },
    {
      title: $gettext('Enabled'),
      key: 'status',
      width: 110,
      render: (_, row) => (
        <AppSwitch
          size="small"
          value={row.status}
          onChange={(status) => handleStatus(row, status)}
        />
      ),
    },
    {
      title: $gettext('Type'),
      key: 'type',
      width: 100,
      render: (_, row) => (
        <Tag>{row.type === 'allow' ? $gettext('Whitelist') : $gettext('Blacklist')}</Tag>
      ),
    },
    {
      title: $gettext('Update Schedule'),
      key: 'schedule',
      minWidth: 160,
      ellipsis: true,
      render: (_, row) => <CronPreview cron={row.schedule} />,
    },
    {
      title: $gettext('IP Ranges'),
      key: 'count',
      dataIndex: 'count',
      width: 100,
      align: 'end',
      render: (count) => count.toLocaleString(),
    },
    {
      title: $gettext('Last Update'),
      key: 'refreshed_at',
      width: 180,
      render: (_, row) => (
        <Flex wrap align="center" className="gap-x-2">
          {formatDateTime(row.refreshed_at)}
          {/* 更新失败时旧列表仍生效 */}
          {row.error && (
            <Tooltip title={row.error}>
              <Tag color="red">{$gettext('Failed')}</Tag>
            </Tooltip>
          )}
        </Flex>
      ),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 190,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => openModal(row) },
            {
              key: 'refresh',
              label: $gettext('Update'),
              onClick: () =>
                submit(firewall.refreshSubscription(row.id), $gettext('Updated successfully')),
            },
            deleteAction({
              name: row.name,
              onClick: () =>
                submit(firewall.deleteSubscription(row.id), $gettext('Deleted successfully')),
            }),
          ]}
        />
      ),
    },
  ]

  const createButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => openModal()}>
      {$gettext('Create Subscription')}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        {createButton}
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
          emptyAction={createButton}
        />
      )}
      <SubscriptionModal open={modalOpen} onOpenChange={setModalOpen} subscription={editing} />
    </>
  )
}
