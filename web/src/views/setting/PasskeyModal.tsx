import { startRegistration, type RegistrationResponseJSON } from '@simplewebauthn/browser'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Input, Typography } from 'antd'
import { useState } from 'react'

import user from '@/api/panel/user'
import AppButton from '@/components/system/AppButton'
import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { useUserStore } from '@/stores'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { openPage } from '@/utils/navigation'
import { queryClient } from '@/utils/query'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: any
}

export default function PasskeyModal({ open, onOpenChange, item }: Props) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      title={`${$gettext('Passkeys')} - ${item?.username}`}
    >
      <Content id={item?.id} />
    </AppModal>
  )
}

function Content({ id }: { id: number }) {
  const listKey = ['user', 'passkeyList', id]
  // 只有当前登录用户自己才能注册通行密钥
  const isSelf = useUserStore((state) => state.id === id)
  const support = useQuery({
    queryKey: ['user', 'passkeySupported'],
    queryFn: () => muteAlert(() => user.passkeySupported()),
  })
  const list = useQuery({
    queryKey: listKey,
    queryFn: () => muteAlert(() => user.passkeyList(id)),
  })
  const error = support.error ?? list.error

  const handleDelete = async (passkeyId: number) => {
    await user.passkeyDelete(passkeyId, id)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      dataIndex: 'name',
      minWidth: 200,
      resizable: true,
      ellipsis: true,
    },
    {
      title: $gettext('Creation Time'),
      key: 'created_at',
      width: 200,
      ellipsis: true,
      render: (_, row) => formatDateTime(row.created_at),
    },
    {
      title: $gettext('Last Used'),
      key: 'last_used_at',
      width: 200,
      ellipsis: true,
      render: (_, row) => (row.last_used_at ? formatDateTime(row.last_used_at) : $gettext('Never')),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 100,
      render: (_, row) => (
        <RowActions
          actions={[deleteAction({ name: row.name, onClick: () => handleDelete(row.id) })]}
        />
      ),
    },
  ]

  if (error) {
    const handleRetry = () => Promise.all([support.refetch(), list.refetch()])
    return <LoadError error={error} onRetry={handleRetry} />
  }

  return (
    <>
      {!isSelf ? (
        <Typography.Paragraph type="secondary">
          {$gettext('Passkeys can only be registered by the user after logging in')}
        </Typography.Paragraph>
      ) : (
        <>
          {support.data === false && (
            <Alert
              showIcon
              type="warning"
              className="mb-4"
              title={$gettext(
                'Passkeys are only available when using a bound domain with a trusted HTTPS certificate.',
              )}
              action={
                <Button size="small" onClick={() => openPage('/setting', 'safe')}>
                  {$gettext('Security Settings')}
                </Button>
              }
            />
          )}
          {support.data && <RegisterBar listKey={listKey} />}
        </>
      )}
      <DataTable
        rowKey="id"
        striped
        loading={list.isFetching}
        columns={columns}
        dataSource={list.data?.items ?? []}
      />
    </>
  )
}

function RegisterBar({ listKey }: { listKey: unknown[] }) {
  const [name, setName] = useState('')
  const [pending, run] = useAsyncPending()
  const trimmed = name.trim()

  const handleRegister = async () => {
    const { publicKey } = await user.passkeyBeginRegister(trimmed)
    let credential: RegistrationResponseJSON
    try {
      credential = await startRegistration({ optionsJSON: publicKey })
    } catch (e: any) {
      if (e.name === 'NotAllowedError') {
        message.warning($gettext('Registration was cancelled'))
      } else {
        message.error($gettext('Passkey registration failed: %{msg}', { msg: e.message }))
      }
      return
    }
    await user.passkeyFinishRegister(credential, trimmed)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Passkey registered successfully'))
    setName('')
  }

  return (
    <TableToolbar>
      <Input
        className="md:w-75"
        placeholder={$gettext('Passkey name')}
        value={name}
        disabled={pending}
        onChange={(e) => setName(e.target.value)}
        onPressEnter={() => trimmed && run(handleRegister)}
      />
      <AppButton
        type="primary"
        loading={pending}
        disabled={!trimmed}
        onClick={() => run(handleRegister)}
      >
        {$gettext('Register New Passkey')}
      </AppButton>
    </TableToolbar>
  )
}
