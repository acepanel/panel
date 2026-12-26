import { PlusOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useState } from 'react'

import rsync from '@/api/apps/rsync'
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
import { openInFiles } from '@/utils/navigation'
import { queryClient } from '@/utils/query'

import ModuleModal from './ModuleModal'

const listKey = ['rsync', 'modules']

/** 模块改动后 rsyncd 会重启，运行状态一并刷新 */
const refreshModules = () => {
  void queryClient.invalidateQueries({ queryKey: listKey })
  void queryClient.invalidateQueries({ queryKey: ['systemctl', 'status', 'rsyncd'] })
}

export default function ModulesView() {
  const [modalOpen, setModalOpen] = useState(false)
  const [current, setCurrent] = useState<any>()

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: listKey,
    queryFn: (page, pageSize) => muteAlert(() => rsync.modules(page, pageSize)),
  })

  const openModal = (module?: any) => {
    setCurrent(module)
    setModalOpen(true)
  }

  const handleDelete = async (name: string) => {
    await rsync.deleteModule(name)
    refreshModules()
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      dataIndex: 'name',
      width: 150,
      resizable: true,
      ellipsis: true,
      render: (name, row) => <a onClick={() => openModal(row)}>{name}</a>,
    },
    {
      title: $gettext('Directory'),
      key: 'path',
      dataIndex: 'path',
      minWidth: 200,
      resizable: true,
      ellipsis: true,
      render: (path) => <a onClick={() => openInFiles(path)}>{path}</a>,
    },
    {
      title: $gettext('User'),
      key: 'auth_user',
      dataIndex: 'auth_user',
      width: 125,
      resizable: true,
      ellipsis: true,
    },
    {
      title: $gettext('Host'),
      key: 'hosts_allow',
      dataIndex: 'hosts_allow',
      width: 135,
      resizable: true,
      ellipsis: true,
    },
    {
      title: $gettext('Read Only'),
      key: 'read_only',
      dataIndex: 'read_only',
      width: 110,
      render: (readOnly) => (readOnly ? $gettext('Yes') : $gettext('No')),
    },
    {
      title: $gettext('Comment'),
      key: 'comment',
      dataIndex: 'comment',
      minWidth: 150,
      resizable: true,
      ellipsis: true,
      render: (comment) => comment || '-',
    },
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
      {$gettext('Add Module')}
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
      <ModuleModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        module={current}
        onSaved={refreshModules}
      />
    </div>
  )
}
