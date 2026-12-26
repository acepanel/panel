import { PlusOutlined } from '@ant-design/icons'
import { Button, Tag } from 'antd'
import { useState } from 'react'

import storage from '@/api/panel/backup-storage'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { formatDateTime, wrapIPv6 } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { openInFiles } from '@/utils/navigation'
import { queryClient } from '@/utils/query'

import { storageListKey } from './backups'
import StorageModal from './StorageModal'

/** 备份存放的位置，凭据和区域不显示 */
const locationOf = ({ type, info }: any): string => {
  if (type === 's3') return joinPath(info.bucket, info.path)
  if (type === 'sftp') return `${wrapIPv6(info.host)}:${info.path}`
  return joinPath(info.url, info.path)
}

const joinPath = (base: string, path: string) =>
  path ? `${base.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}` : base

const typeLabels = (): Record<string, string> => ({
  local: $gettext('Local'),
  s3: 'S3',
  sftp: 'SFTP',
  webdav: 'WebDAV',
})

export default function StorageView() {
  const [modalOpen, setModalOpen] = useState(false)
  const [editItem, setEditItem] = useState<any>()

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: storageListKey,
    queryFn: (page, pageSize) => muteAlert(() => storage.list(page, pageSize)),
  })

  const openModal = (item?: any) => {
    setEditItem(item)
    setModalOpen(true)
  }

  const handleDelete = async (id: number) => {
    await storage.delete(id)
    void queryClient.invalidateQueries({ queryKey: storageListKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: 180,
      resizable: true,
      ellipsis: true,
      render: (_, row) =>
        row.type === 'local' ? row.name : <a onClick={() => openModal(row)}>{row.name}</a>,
    },
    {
      title: $gettext('Type'),
      key: 'type',
      width: 120,
      render: (_, row) => <Tag>{typeLabels()[row.type] ?? row.type}</Tag>,
    },
    {
      title: $gettext('Location'),
      key: 'location',
      minWidth: 300,
      resizable: true,
      ellipsis: true,
      render: (_, row) =>
        row.type === 'local' ? (
          <a onClick={() => openInFiles(row.info.path)}>{row.info.path}</a>
        ) : (
          locationOf(row)
        ),
    },
    {
      title: $gettext('Created At'),
      key: 'created_at',
      width: 200,
      // 本地存储为内置项，没有创建时间
      render: (_, row) => (row.type === 'local' ? '-' : formatDateTime(row.created_at)),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 150,
      // 本地存储不能修改和删除
      render: (_, row) =>
        row.type !== 'local' && (
          <RowActions
            actions={[
              { key: 'edit', label: $gettext('Edit'), onClick: () => openModal(row) },
              deleteAction({ name: row.name, onClick: () => handleDelete(row.id) }),
            ]}
          />
        ),
    },
  ]

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => openModal()}>
          {$gettext('Add Storage')}
        </Button>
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
      <StorageModal open={modalOpen} onOpenChange={setModalOpen} editItem={editItem} />
    </>
  )
}
