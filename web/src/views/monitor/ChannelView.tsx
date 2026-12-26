import { PlusOutlined } from '@ant-design/icons'
import { Button, Tag } from 'antd'
import { useState } from 'react'

import notify from '@/api/panel/notify'
import AppSwitch from '@/components/system/AppSwitch'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import ChannelModal from './ChannelModal'
import { fromChannel } from './models'

const listKey = ['notify', 'channels']

export default function ChannelView() {
  const [modalOpen, setModalOpen] = useState(false)
  const [editingChannel, setEditingChannel] = useState<any>()

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: listKey,
    queryFn: (page, pageSize) => muteAlert(() => notify.channels(page, pageSize)),
    pageSizes: [20, 50, 100],
  })

  const openModal = (channel?: any) => {
    setEditingChannel(channel)
    setModalOpen(true)
  }

  const handleEnabled = async (channel: any, enabled: boolean) => {
    await notify.updateChannel(channel.id, { ...fromChannel(channel), enabled })
    await queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Saved successfully'))
  }

  const handleTest = async (id: number) => {
    await notify.testChannel(id)
    message.success($gettext('Test notification sent'))
  }

  const handleDelete = async (id: number) => {
    await notify.deleteChannel(id)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: 180,
      resizable: true,
      ellipsis: true,
      render: (_, row) => <a onClick={() => openModal(row)}>{row.name}</a>,
    },
    {
      title: $gettext('Enabled'),
      key: 'enabled',
      width: 110,
      render: (_, row) => (
        <AppSwitch
          size="small"
          value={row.enabled}
          onChange={(enabled) => handleEnabled(row, enabled)}
        />
      ),
    },
    {
      title: $gettext('Type'),
      key: 'type',
      width: 130,
      render: () => <Tag>{$gettext('SMTP Email')}</Tag>,
    },
    {
      title: $gettext('Recipients'),
      key: 'config',
      minWidth: 300,
      resizable: true,
      ellipsis: true,
      render: (_, row) => row.config?.to?.join(', '),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 170,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => openModal(row) },
            { key: 'test', label: $gettext('Test'), onClick: () => handleTest(row.id) },
            deleteAction({ name: row.name, onClick: () => handleDelete(row.id) }),
          ]}
        />
      ),
    },
  ]

  const addButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => openModal()}>
      {$gettext('Add Channel')}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        {addButton}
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
          emptyAction={addButton}
        />
      )}
      <ChannelModal open={modalOpen} onOpenChange={setModalOpen} channel={editingChannel} />
    </>
  )
}
