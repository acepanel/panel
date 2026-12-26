import { PlusOutlined } from '@ant-design/icons'
import { Button, Flex, Popover, Select, Tag, Tooltip, Typography } from 'antd'
import { useState } from 'react'

import database from '@/api/panel/database'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import InlineInput from '@/components/system/InlineInput'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { usePageSize } from '@/hooks/usePageSize'
import { useTablePagination } from '@/hooks/useTablePagination'
import { formatDateTime } from '@/utils/common'
import { databaseFeatures } from '@/utils/database'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import ConfirmContent from './ConfirmContent'
import CreateUserModal from './CreateUserModal'
import { accountName } from './helpers'
import { useDatabaseUsers } from './hooks/useDatabaseUsers'
import PasswordCell from './PasswordCell'
import ServerLabel from './ServerLabel'
import UpdateUserModal from './UpdateUserModal'

const listKey = ['database', 'userList']

export default function UserList({ servers }: { servers: any[] }) {
  const [filter, setFilter] = useState<{ keyword: string; serverId?: number }>({ keyword: '' })
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = usePageSize('database/user')
  const [createOpen, setCreateOpen] = useState(false)
  const [updateOpen, setUpdateOpen] = useState(false)
  const [updateUser, setUpdateUser] = useState<any>()
  const { users, error, isFetching, refetch } = useDatabaseUsers()
  const accountServers = servers.filter((server) => databaseFeatures(server.type).access !== '')

  const { keyword, serverId } = filter
  const matches = (user: any) =>
    [accountName(user), user.remark, user.server.name, ...user.privileges, ...user.owned].some(
      (text) => text.toLowerCase().includes(keyword.toLowerCase()),
    )
  const items = users.filter(
    (user) => (!serverId || user.server_id === serverId) && (!keyword || matches(user)),
  )
  const pagination = useTablePagination({
    page,
    pageSize,
    total: items.length,
    onChange: (page, size) => {
      setPage(page)
      setPageSize(size)
    },
  })

  const handleFilter = (patch: Partial<typeof filter>) => {
    setFilter({ ...filter, ...patch })
    setPage(1)
  }

  const handleUpdate = (user: any) => {
    setUpdateUser(user)
    setUpdateOpen(true)
  }

  const handleRemark = async (id: number, remark: string) => {
    await database.userRemark(id, remark)
    await queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Saved successfully'))
  }

  const handleDelete = async (id: number) => {
    await database.userDelete(id)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Username'),
      key: 'username',
      minWidth: 170,
      resizable: true,
      ellipsis: true,
      render: (_, row) => {
        const name = accountName(row) || $gettext('None')
        // 引擎中已不存在的账号只能删除记录
        return row.missing ? name : <a onClick={() => handleUpdate(row)}>{name}</a>
      },
    },
    {
      title: $gettext('Status'),
      key: 'status',
      width: 110,
      render: (_, row) => <UserStatus row={row} />,
    },
    {
      title: $gettext('Password'),
      key: 'password',
      width: 150,
      render: (_, row) => <PasswordCell value={row.password} placeholder={$gettext('Not saved')} />,
    },
    {
      title: $gettext('Server'),
      key: 'server',
      width: 170,
      render: (_, { server }) => <ServerLabel type={server.type} name={server.name} />,
    },
    {
      title: $gettext('Privileges'),
      key: 'privileges',
      minWidth: 165,
      render: (_, row) => <Privileges row={row} />,
    },
    {
      title: $gettext('Remark'),
      key: 'remark',
      minWidth: 145,
      resizable: true,
      render: (_, row) => (
        <InlineInput value={row.remark} onSave={(remark) => handleRemark(row.id, remark)} />
      ),
    },
    {
      title: $gettext('Update Date'),
      key: 'updated_at',
      width: 120,
      render: (_, row) => (
        <Tooltip title={formatDateTime(row.updated_at)}>
          {formatDateTime(row.updated_at, 'YYYY-MM-DD')}
        </Tooltip>
      ),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 120,
      render: (_, row) => (
        <RowActions
          actions={[
            !row.missing && {
              key: 'edit',
              label: $gettext('Edit'),
              onClick: () => handleUpdate(row),
            },
            deleteAction({
              content: (
                <ConfirmContent server={row.server.name}>
                  {$gettext('Are you sure you want to delete %{ name }?', {
                    name: accountName(row),
                  })}
                </ConfirmContent>
              ),
              countdown: 5,
              onClick: () => handleDelete(row.id),
            }),
          ]}
        />
      ),
    },
  ]

  const createButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
      {$gettext('Create User')}
    </Button>
  )

  return (
    <>
      <TableToolbar
        extra={
          <>
            <Select
              allowClear
              className="md:w-48"
              placeholder={$gettext('Select server')}
              value={serverId}
              options={accountServers.map(({ id, type, name }) => ({
                label: <ServerLabel type={type} name={name} />,
                value: id,
              }))}
              onChange={(serverId) => handleFilter({ serverId })}
            />
            <SearchInput onSearch={(keyword) => handleFilter({ keyword })} />
            <RefreshButton loading={isFetching} onClick={() => refetch()} />
          </>
        }
      >
        {createButton}
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <DataTable
          rowKey="id"
          striped
          loading={isFetching}
          columns={columns}
          dataSource={items}
          pagination={pagination}
          emptyAction={users.length === 0 && createButton}
        />
      )}
      <CreateUserModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        servers={accountServers}
        serverId={serverId}
      />
      <UpdateUserModal open={updateOpen} onOpenChange={setUpdateOpen} user={updateUser} />
    </>
  )
}

function UserStatus({ row }: { row: any }) {
  if (row.error) {
    return (
      <Tooltip title={row.error}>
        <Tag color="orange">{$gettext('Read failed')}</Tag>
      </Tooltip>
    )
  }
  if (row.missing) {
    return (
      <Tooltip title={$gettext('This account no longer exists in the database')}>
        <Tag color="red">{$gettext('Not found')}</Tag>
      </Tooltip>
    )
  }
  return <Tag color="green">{$gettext('Valid')}</Tag>
}

function Privileges({ row: { privileges, owned, others } }: { row: any }) {
  if (privileges.length + owned.length + others.length === 0) return '-'
  return (
    <Flex wrap align="center" className="gap-1">
      {privileges.map((name: string) => (
        <Tag key={name}>{name}</Tag>
      ))}
      {owned.map((name: string) => (
        <Tag key={`owner:${name}`}>
          {$gettext('Owner')}: {name}
        </Tag>
      ))}
      {others.length > 0 && (
        <Popover
          classNames={{ content: 'cus-scroll-y max-h-70 max-w-[min(30rem,calc(100vw-3rem))]' }}
          title={$gettext('Others')}
          content={
            <>
              <Typography.Text type="secondary">
                {$gettext('Shown as reported by the database and not managed by the panel')}
              </Typography.Text>
              {others.map((line: string, index: number) => (
                <div key={index} className="mt-1">
                  {line}
                </div>
              ))}
            </>
          }
        >
          <Tag>+{others.length}</Tag>
        </Popover>
      )}
    </Flex>
  )
}
