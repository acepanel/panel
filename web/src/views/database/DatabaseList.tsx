import { PlusOutlined } from '@ant-design/icons'
import { Alert, Button, Form } from 'antd'
import { useState } from 'react'

import database from '@/api/panel/database'
import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import InlineInput from '@/components/system/InlineInput'
import LoadError from '@/components/system/LoadError'
import ModalFooter from '@/components/system/ModalFooter'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { databaseFeatures } from '@/utils/database'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import { AccountInput } from './AccountFields'
import ConfirmContent from './ConfirmContent'
import CreateDatabaseModal from './CreateDatabaseModal'
import DatabaseAccounts from './DatabaseAccounts'
import { useDatabaseUsers } from './hooks/useDatabaseUsers'
import { PgAdminButton, PhpMyAdminButton } from './QuickOpenButtons'
import UpdateUserModal from './UpdateUserModal'

const listKey = ['database', 'list']
const userKey = ['database', 'userList']

interface DatabaseListProps {
  type: string
  /** 该类型的服务器 */
  servers: any[]
}

export default function DatabaseList({ type, servers }: DatabaseListProps) {
  const [keyword, setKeyword] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [ownerOpen, setOwnerOpen] = useState(false)
  const [ownerRow, setOwnerRow] = useState<any>()
  const [userOpen, setUserOpen] = useState(false)
  const [user, setUser] = useState<any>()
  const features = databaseFeatures(type)
  const isOwner = features.access === 'owner'

  const { data, items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: [...listKey, type, keyword],
    queryFn: (page, pageSize) => muteAlert(() => database.list(page, pageSize, type, keyword)),
  })
  const { users, isLoading: usersLoading, refetch: refetchUsers } = useDatabaseUsers()
  // 读取失败、库未列出的服务器
  const failed: any[] = data?.failed ?? []

  const usersOf = (row: any) =>
    users.filter(
      ({ server_id, privileges, owned }) =>
        server_id === row.server_id && (privileges.includes(row.name) || owned.includes(row.name)),
    )

  const handleEditUser = (user: any) => {
    setUser(user)
    setUserOpen(true)
  }

  const handleComment = async (row: any, comment: string) => {
    await database.comment(row.server_id, row.name, comment)
    await queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Saved successfully'))
  }

  const handleDelete = async (row: any) => {
    await database.delete(row.server_id, row.name)
    void queryClient.invalidateQueries({ queryKey: listKey })
    void queryClient.invalidateQueries({ queryKey: userKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Database Name'),
      key: 'name',
      dataIndex: 'name',
      minWidth: 180,
      resizable: true,
      ellipsis: true,
    },
    {
      title: isOwner ? $gettext('Owner') : $gettext('User'),
      key: 'user',
      minWidth: 160,
      render: (_, row) => (
        <DatabaseAccounts
          users={usersOf(row)}
          loading={usersLoading}
          fallback={row.owner}
          onEdit={handleEditUser}
        />
      ),
    },
    {
      title: $gettext('Server'),
      key: 'server',
      dataIndex: 'server',
      width: 160,
      ellipsis: true,
    },
  ]
  if (features.encoding) {
    columns.push({
      title: $gettext('Encoding'),
      key: 'encoding',
      dataIndex: 'encoding',
      width: 120,
    })
  }
  if (features.comment) {
    columns.push({
      title: $gettext('Comment'),
      key: 'comment',
      minWidth: 180,
      resizable: true,
      render: (_, row) => (
        <InlineInput value={row.comment} onSave={(comment) => handleComment(row, comment)} />
      ),
    })
  }
  columns.push({
    title: $gettext('Actions'),
    key: 'actions',
    width: isOwner ? 190 : 100,
    render: (_, row) => (
      <RowActions
        actions={[
          isOwner && {
            key: 'owner',
            label: $gettext('Change Owner'),
            onClick: () => {
              setOwnerRow(row)
              setOwnerOpen(true)
            },
          },
          deleteAction({
            content: (
              <ConfirmContent server={row.server}>
                {$gettext('Are you sure you want to delete %{ name }?', { name: row.name })}
              </ConfirmContent>
            ),
            countdown: 5,
            onClick: () => handleDelete(row),
          }),
        ]}
      />
    ),
  })

  const createButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
      {$gettext('Create Database')}
    </Button>
  )

  return (
    <>
      {failed.length > 0 && (
        <Alert
          showIcon
          type="warning"
          className="mb-4"
          title={failed.map((item) => (
            <div key={item.server_id}>
              {$gettext('Databases on server %{ server } could not be read: %{ error }', {
                server: item.server,
                error: item.error,
              })}
            </div>
          ))}
        />
      )}
      <TableToolbar
        extra={
          <>
            <SearchInput onSearch={setKeyword} />
            <RefreshButton
              loading={loading}
              onClick={() => Promise.all([refresh(), refetchUsers()])}
            />
          </>
        }
      >
        {createButton}
        {type === 'mysql' && <PhpMyAdminButton servers={servers} />}
        {type === 'postgresql' && (
          <PgAdminButton hasTLS={servers.some((server) => server.tls && !server.tls_skip_verify)} />
        )}
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable
          rowKey={(row) => `${row.server_id}:${row.name}`}
          loading={loading}
          columns={columns}
          dataSource={items}
          pagination={pagination}
          emptyAction={!keyword && createButton}
        />
      )}
      <CreateDatabaseModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        type={type}
        servers={servers}
      />
      <UpdateUserModal open={userOpen} onOpenChange={setUserOpen} user={user} />
      <AppModal
        size="sm"
        open={ownerOpen}
        onOpenChange={setOwnerOpen}
        title={`${$gettext('Change Owner')} - ${ownerRow?.name}`}
      >
        <OwnerForm row={ownerRow} onClose={() => setOwnerOpen(false)} />
      </AppModal>
    </>
  )
}

function OwnerForm({ row, onClose }: { row: any; onClose: () => void }) {
  const [form] = Form.useForm<{ owner: string }>()

  const handleSubmit = async () => {
    try {
      await database.owner(row.server_id, row.name, form.getFieldsValue().owner)
    } finally {
      void queryClient.invalidateQueries({ queryKey: listKey })
      void queryClient.invalidateQueries({ queryKey: userKey })
    }
    message.success($gettext('Saved successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ owner: row.owner }}>
      <Alert
        showIcon
        type="warning"
        className="mb-4"
        title={$gettext(
          'Only the owner of the database itself is changed. Tables already in it still belong to their previous owners, and the new owner cannot read them by default.',
        )}
      />
      <Form.Item name="owner" label={$gettext('Owner')} rules={[{ required: true }]}>
        <AccountInput serverId={row.server_id} placeholder={$gettext('Enter username')} />
      </Form.Item>
      <ModalFooter onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
