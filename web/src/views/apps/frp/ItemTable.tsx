import { PlusOutlined } from '@ant-design/icons'
import { Button, Tag, Typography } from 'antd'
import { useState, type ComponentType } from 'react'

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

import { refreshItems, type ItemKind, type ItemModalProps } from './shared'

interface ItemTableProps {
  kind: ItemKind
  fetch: (page: number, pageSize: number) => Promise<any>
  update: (name: string, item: any) => Promise<unknown>
  remove: (name: string) => Promise<unknown>
  /** 类型与操作之间的列 */
  columns: DataTableColumn<any>[]
  addText: string
  tip: string
  modal: ComponentType<ItemModalProps>
}

/** Frpc 的代理、访客列表 */
export default function ItemTable({
  kind,
  fetch,
  update,
  remove,
  columns: ownColumns,
  addText,
  tip,
  modal: EditModal,
}: ItemTableProps) {
  const [modalOpen, setModalOpen] = useState(false)
  const [editItem, setEditItem] = useState<any>()
  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: ['frp', kind],
    queryFn: (page, pageSize) => muteAlert(() => fetch(page, pageSize)),
  })

  const openModal = (row?: any) => {
    setEditItem(row)
    setModalOpen(true)
  }

  const handleToggle = async (row: any, enabled: boolean) => {
    await update(row.name, { ...row, enabled })
    await refreshItems(kind)
    message.success($gettext('Saved successfully'))
  }

  const handleDelete = async (name: string) => {
    await remove(name)
    void refreshItems(kind)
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
      render: (name, row) => <a onClick={() => openModal(row)}>{name}</a>,
    },
    {
      title: $gettext('Status'),
      key: 'enabled',
      width: 90,
      render: (_, row) => (
        <AppSwitch
          size="small"
          value={row.enabled !== false}
          onChange={(enabled) => handleToggle(row, enabled)}
        />
      ),
    },
    {
      title: $gettext('Type'),
      key: 'type',
      dataIndex: 'type',
      width: 100,
      render: (type) => <Tag>{type}</Tag>,
    },
    ...ownColumns,
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 130,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => openModal(row) },
            deleteAction({ name: row.name, onClick: () => handleDelete(row.name) }),
          ]}
        />
      ),
    },
  ]

  const addButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => openModal()}>
      {addText}
    </Button>
  )

  return (
    <>
      <Typography.Paragraph type="secondary">{tip}</Typography.Paragraph>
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
      <EditModal open={modalOpen} onOpenChange={setModalOpen} editItem={editItem} />
    </>
  )
}
