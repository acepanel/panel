import { PlusOutlined } from '@ant-design/icons'
import { Button, Flex, Tag } from 'antd'
import { useState } from 'react'

import user from '@/api/panel/user'
import AppSwitch from '@/components/system/AppSwitch'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { useUserStore } from '@/stores'
import { formatDateTime } from '@/utils/common'
import { confirmAction } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import CreateModal from './CreateModal'
import EditModal from './EditModal'
import PasskeyModal from './PasskeyModal'
import TokenModal from './TokenModal'
import TwoFaModal from './TwoFaModal'

const listKey = ['user', 'list']

type Dialog = 'create' | 'edit' | 'token' | 'passkey' | 'twoFa'

export default function SettingUser() {
  const currentUserId = useUserStore((state) => state.id)
  const [dialog, setDialog] = useState<Dialog>()
  const [current, setCurrent] = useState<any>()

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: listKey,
    queryFn: (page, pageSize) => muteAlert(() => user.list(page, pageSize)),
  })

  const openDialog = (name: Dialog, row: any) => {
    setCurrent(row)
    setDialog(name)
  }

  const dialogProps = (name: Dialog) => ({
    open: dialog === name,
    onOpenChange: (open: boolean) => setDialog(open ? name : undefined),
    item: current,
  })

  const disableTwoFa = async (id: number) => {
    await user.updateTwoFA(id, '', '')
    await queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Disabled successfully'))
  }

  const handleTwoFa = async (row: any, enabled: boolean) => {
    if (enabled) return openDialog('twoFa', row)
    await confirmAction({
      title: $gettext('2FA'),
      content: $gettext(
        'Are you sure you want to disable 2FA for %{ name }? Only the password will be needed to log in.',
        { name: row.username },
      ),
      okText: $gettext('Disable'),
      onConfirm: () => disableTwoFa(row.id),
    })
  }

  const handleDelete = async (id: number) => {
    await user.delete(id)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Username'),
      key: 'username',
      minWidth: 180,
      resizable: true,
      render: (_, row) => (
        <Flex align="center" gap="small">
          <a className="truncate" onClick={() => openDialog('edit', row)}>
            {row.username}
          </a>
          {row.id === currentUserId && <Tag>{$gettext('Current User')}</Tag>}
        </Flex>
      ),
    },
    {
      title: $gettext('2FA'),
      key: 'two_fa',
      width: 120,
      render: (_, row) => (
        <AppSwitch
          size="small"
          value={row.two_fa}
          onChange={(enabled) => handleTwoFa(row, enabled)}
        />
      ),
    },
    {
      title: $gettext('Email'),
      key: 'email',
      minWidth: 200,
      resizable: true,
      ellipsis: true,
      render: (_, row) => row.email || '-',
    },
    {
      title: $gettext('Creation Time'),
      key: 'created_at',
      width: 180,
      ellipsis: true,
      render: (_, row) => formatDateTime(row.created_at),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 320,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => openDialog('edit', row) },
            {
              key: 'token',
              label: $gettext('Access Tokens'),
              onClick: () => openDialog('token', row),
            },
            {
              key: 'passkey',
              label: $gettext('Passkeys'),
              onClick: () => openDialog('passkey', row),
            },
            deleteAction({ name: row.username, onClick: () => handleDelete(row.id) }),
          ]}
        />
      ),
    },
  ]

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setDialog('create')}>
          {$gettext('Create User')}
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
      <CreateModal {...dialogProps('create')} />
      <EditModal {...dialogProps('edit')} />
      <TwoFaModal {...dialogProps('twoFa')} />
      <TokenModal {...dialogProps('token')} />
      <PasskeyModal {...dialogProps('passkey')} />
    </>
  )
}
