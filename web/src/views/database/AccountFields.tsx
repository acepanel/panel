import { useQuery } from '@tanstack/react-query'
import { Form, Input, Select, Typography } from 'antd'
import type { ComponentProps } from 'react'

import database from '@/api/panel/database'
import PasswordInput from '@/components/common/PasswordInput'
import SuggestInput from '@/components/common/SuggestInput'
import FormGrid from '@/components/system/FormGrid'
import { databaseFeatures } from '@/utils/database'
import { $gettext } from '@/utils/gettext'

import { useDatabaseUsers } from './hooks/useDatabaseUsers'

interface AccountInputProps extends Omit<
  ComponentProps<typeof SuggestInput>,
  'options' | 'filter'
> {
  serverId?: number | null
}

/** 用户名输入框，候选为服务器上已有的用户 */
export function AccountInput({ serverId, ...props }: AccountInputProps) {
  const { users } = useDatabaseUsers()
  const names = new Set<string>(
    users
      .filter((user) => user.server_id === serverId && !user.missing)
      .map((user) => user.username),
  )

  return <SuggestInput {...props} filter options={[...names].map((value) => ({ value }))} />
}

/** 授权的库与权限说明，按所有者管理的类型只有说明 */
export function PrivilegesField({ server }: { server?: any }) {
  const type = server?.type ?? ''
  const { access, hint } = databaseFeatures(type)
  const { data } = useQuery({
    queryKey: ['database', 'list', type, 1, 10000],
    queryFn: () => database.list(1, 10000, type),
    enabled: access === 'grant',
  })

  if (access !== 'grant') {
    return (
      hint && (
        <Typography.Paragraph type="secondary" className="mb-6">
          {hint()}
        </Typography.Paragraph>
      )
    )
  }
  const databases: any[] = data?.items ?? []

  return (
    <Form.Item
      name="privileges"
      label={$gettext('Privileges')}
      extra={
        <>
          <div>
            {$gettext(
              'If the privilege databases does not exist, it will be created automatically.',
            )}
          </div>
          {hint?.()}
        </>
      }
    >
      <Select
        mode="tags"
        tokenSeparators={[',', ';', ' ']}
        placeholder={$gettext('Enter database name')}
        options={databases
          .filter((item) => item.server_id === server.id)
          .map(({ name }) => ({ label: name, value: name }))}
      />
    </Form.Item>
  )
}

/** 新账号的用户名与密码，host 为 true 时可限定登录主机 */
export function NewAccountFields({ host }: { host: boolean }) {
  return (
    <FormGrid columns={2}>
      <Form.Item name="username" label={$gettext('Username')} rules={[{ required: true }]}>
        <Input placeholder={$gettext('Enter username')} />
      </Form.Item>
      <Form.Item name="password" label={$gettext('Password')} rules={[{ required: true }]}>
        <PasswordInput placeholder={$gettext('Enter password')} />
      </Form.Item>
      {host && <HostFields />}
    </FormGrid>
  )
}

/** 允许登录的主机，host_type 为 specific 时取 host */
function HostFields() {
  const hostType = Form.useWatch('host_type')

  return (
    <>
      <Form.Item name="host_type" label={$gettext('Host')}>
        <Select
          placeholder={$gettext('Select host')}
          options={[
            { label: $gettext('Local (localhost)'), value: 'localhost' },
            { label: $gettext('All (%)'), value: '%' },
            { label: $gettext('Specific'), value: 'specific' },
          ]}
        />
      </Form.Item>
      {hostType === 'specific' && (
        <Form.Item name="host" label={$gettext('Specific Host')} rules={[{ required: true }]}>
          <Input placeholder={$gettext('Enter supported host address')} />
        </Form.Item>
      )}
    </>
  )
}
