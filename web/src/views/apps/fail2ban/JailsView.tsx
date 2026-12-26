import { PlusOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useState } from 'react'

import fail2ban from '@/api/apps/fail2ban'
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

import AddJailModal from './AddJailModal'
import EditJailModal from './EditJailModal'
import JailInfoModal from './JailInfoModal'

// 第二段写 load，服务启停后随负载状态一起重取
const listKey = ['fail2ban', 'load', 'jails']

const refreshJails = () => queryClient.invalidateQueries({ queryKey: listKey })

export default function JailsView() {
  const [addOpen, setAddOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
  const [current, setCurrent] = useState<any>()

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: listKey,
    queryFn: (page, pageSize) => muteAlert(() => fail2ban.jails(page, pageSize)),
  })

  const handleEdit = (row: any) => {
    setCurrent(row)
    setEditOpen(true)
  }

  const handleView = (row: any) => {
    setCurrent(row)
    setInfoOpen(true)
  }

  const handleToggle = async (row: any, enabled: boolean) => {
    await fail2ban.update(row.name, { ...row, enabled })
    await refreshJails()
    message.success($gettext('Saved successfully'))
  }

  const handleDelete = async (name: string) => {
    await fail2ban.delete(name)
    void refreshJails()
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      dataIndex: 'name',
      minWidth: 150,
      resizable: true,
      ellipsis: true,
      render: (name, row) => <a onClick={() => handleEdit(row)}>{name}</a>,
    },
    {
      title: $gettext('Status'),
      key: 'enabled',
      width: 80,
      render: (_, row) => (
        <AppSwitch
          size="small"
          value={row.enabled}
          onChange={(enabled) => handleToggle(row, enabled)}
        />
      ),
    },
    {
      title: $gettext('Port'),
      key: 'port',
      dataIndex: 'port',
      minWidth: 110,
      ellipsis: true,
    },
    {
      title: $gettext('Currently Banned'),
      key: 'banned',
      width: 165,
      align: 'end',
      render: (_, row) =>
        row.currently_ban == null ? (
          '-'
        ) : (
          <a onClick={() => handleView(row)}>{row.currently_ban}</a>
        ),
    },
    {
      title: $gettext('Max Retries'),
      key: 'max_retry',
      dataIndex: 'max_retry',
      width: 130,
      align: 'end',
    },
    {
      title: $gettext('Find Time'),
      key: 'find_time',
      dataIndex: 'find_time',
      width: 110,
      align: 'end',
      render: (seconds) => `${seconds} ${$gettext('sec')}`,
    },
    {
      title: $gettext('Ban Time'),
      key: 'ban_time',
      dataIndex: 'ban_time',
      width: 115,
      align: 'end',
      render: (seconds) => `${seconds} ${$gettext('sec')}`,
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 130,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => handleEdit(row) },
            deleteAction({ name: row.name, onClick: () => handleDelete(row.name) }),
          ]}
        />
      ),
    },
  ]

  const addButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => setAddOpen(true)}>
      {$gettext('Add Rule')}
    </Button>
  )

  return (
    <div>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        {addButton}
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable
          rowKey="name"
          striped
          loading={loading}
          columns={columns}
          dataSource={items}
          pagination={pagination}
          emptyAction={addButton}
        />
      )}
      <AddJailModal open={addOpen} onOpenChange={setAddOpen} onSaved={refreshJails} />
      <EditJailModal
        open={editOpen}
        onOpenChange={setEditOpen}
        jail={current}
        onSaved={refreshJails}
      />
      <JailInfoModal
        open={infoOpen}
        onOpenChange={setInfoOpen}
        name={current?.name}
        onUnbanned={refreshJails}
      />
    </div>
  )
}
