import { ArrowLeftOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Typography } from 'antd'
import { useState, type ReactNode } from 'react'

import database from '@/api/panel/database'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import ElasticsearchDocModal from './ElasticsearchDocModal'

interface ElasticsearchDocListProps {
  serverId: number
  index: string
  serverSelect: ReactNode
  onBack: () => void
}

/** 索引中的文档 */
export default function ElasticsearchDocList({
  serverId,
  index,
  serverSelect,
  onBack,
}: ElasticsearchDocListProps) {
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editId, setEditId] = useState('')

  const { items, loading, error, pagination, refresh, reload } = usePagedTable({
    queryKey: ['database', 'esData', serverId, index, search],
    queryFn: (page, pageSize) => database.esData(serverId, index, page, pageSize, search),
  })

  const handleEdit = (id: string) => {
    setEditId(id)
    setEditOpen(true)
  }

  const handleDelete = async (id: string) => {
    await database.esDocumentDelete(serverId, index, id)
    void queryClient.invalidateQueries({ queryKey: ['database', 'esData'] })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: 'ID',
      key: 'id',
      dataIndex: 'id',
      width: 250,
      ellipsis: true,
      render: (id) => <Typography.Link onClick={() => handleEdit(id)}>{id}</Typography.Link>,
    },
    {
      title: $gettext('Content'),
      key: 'source',
      dataIndex: 'source',
      minWidth: 300,
      resizable: true,
      ellipsis: true,
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 180,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => handleEdit(row.id) },
            deleteAction({ name: row.id, onClick: () => handleDelete(row.id) }),
          ]}
        />
      ),
    },
  ]

  const createButton = (
    <Button
      type="primary"
      icon={<PlusOutlined />}
      disabled={!!error}
      onClick={() => setCreateOpen(true)}
    >
      {$gettext('Create Document')}
    </Button>
  )

  return (
    <>
      <TableToolbar
        extra={
          <>
            {serverSelect}
            <SearchInput
              manual
              className="md:w-75"
              placeholder={$gettext('Search query, e.g. field:value')}
              onSearch={setSearch}
            />
            <RefreshButton loading={loading} onClick={refresh} />
          </>
        }
      >
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          title={$gettext('Back to Indices')}
          aria-label={$gettext('Back to Indices')}
          onClick={onBack}
        />
        <Typography.Text strong ellipsis={{ tooltip: index }} className="me-2 max-w-60">
          {index}
        </Typography.Text>
        {createButton}
      </TableToolbar>
      {error ? (
        // ES 只能翻到前 10000 条，重试时回到第一页
        <LoadError error={error} onRetry={reload} />
      ) : (
        <DataTable
          rowKey="id"
          striped
          loading={loading}
          columns={columns}
          dataSource={items}
          pagination={pagination}
          emptyAction={!search && createButton}
        />
      )}
      <ElasticsearchDocModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        serverId={serverId}
        index={index}
      />
      <ElasticsearchDocModal
        open={editOpen}
        onOpenChange={setEditOpen}
        serverId={serverId}
        index={index}
        docId={editId}
      />
    </>
  )
}
