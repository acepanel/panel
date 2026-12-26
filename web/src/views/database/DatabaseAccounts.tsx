import { Button, Flex, Popover, Skeleton, Tag, Typography } from 'antd'
import { useState } from 'react'

import { $gettext } from '@/utils/gettext'

import { accountName } from './helpers'
import PasswordCell from './PasswordCell'

interface DatabaseAccountsProps {
  users: any[]
  loading: boolean
  /** 不在用户列表里的所有者 */
  fallback: string
  onEdit: (user: any) => void
}

/** 能使用该库的用户，点开查看账号密码 */
export default function DatabaseAccounts({
  users,
  loading,
  fallback,
  onEdit,
}: DatabaseAccountsProps) {
  const [open, setOpen] = useState(false)
  if (users.length === 0) {
    return loading && !fallback ? <Skeleton.Button active size="small" /> : fallback || '-'
  }

  const handleEdit = (user: any) => {
    setOpen(false)
    onEdit(user)
  }

  return (
    <Flex>
      <Popover
        trigger="click"
        open={open}
        onOpenChange={setOpen}
        classNames={{ content: 'cus-scroll-y max-h-80 w-70' }}
        content={
          <Flex vertical gap="medium">
            {users.map((user) => (
              <AccountInfo key={user.id} user={user} onEdit={() => handleEdit(user)} />
            ))}
          </Flex>
        }
      >
        <a className="flex max-w-full items-center gap-2">
          <span className="truncate">{accountName(users[0])}</span>
          {users.length > 1 && <Tag className="cursor-pointer">+{users.length - 1}</Tag>}
        </a>
      </Popover>
    </Flex>
  )
}

function AccountInfo({ user, onEdit }: { user: any; onEdit: () => void }) {
  return (
    <div className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1">
      <Typography.Text type="secondary">{$gettext('Username')}</Typography.Text>
      <Typography.Text
        copyable={{ text: user.username }}
        className="[&_.ant-typography-copy]:text-inherit"
      >
        {accountName(user)}
      </Typography.Text>
      <Typography.Text type="secondary">{$gettext('Password')}</Typography.Text>
      <PasswordCell value={user.password} placeholder={$gettext('Not saved')} />
      <Button
        type="link"
        size="small"
        className="col-start-2 justify-self-start px-0"
        onClick={onEdit}
      >
        {$gettext('Change Password')}
      </Button>
    </div>
  )
}
