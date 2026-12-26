import { Form, Input, Select } from 'antd'
import { useState } from 'react'

import database from '@/api/panel/database'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { databaseFeatures } from '@/utils/database'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import { NewAccountFields, PrivilegesField } from './AccountFields'
import { accountHost, defaultAccount, defaultHostType, defaultServer, fillDefault } from './helpers'
import ServerLabel from './ServerLabel'

interface CreateUserModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 支持管理账号的服务器 */
  servers: any[]
  /** 列表当前筛选的服务器，作为默认值 */
  serverId?: number
}

export default function CreateUserModal({
  open,
  onOpenChange,
  servers,
  serverId,
}: CreateUserModalProps) {
  return (
    <AppModal open={open} onOpenChange={onOpenChange} title={$gettext('Create User')}>
      <CreateForm servers={servers} serverId={serverId} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const defaultModel = (server?: any) => ({
  server_id: (server?.id ?? null) as number | null,
  ...defaultAccount(server),
  privileges: [] as string[],
  remark: '',
})

interface CreateFormProps extends Pick<CreateUserModalProps, 'servers' | 'serverId'> {
  onClose: () => void
}

function CreateForm({ servers, serverId, onClose }: CreateFormProps) {
  const [form] = Form.useForm<ReturnType<typeof defaultModel>>()
  const find = (id?: number | null) => servers.find((server) => server.id === id)
  const [initial] = useState(() => defaultModel(find(serverId) ?? defaultServer(servers)))

  const handleServerChange = (id: number) => {
    // 已选的库属于原来的服务器
    form.setFieldValue('privileges', [])
    fillDefault(form, 'host_type', defaultHostType(find(id)))
  }

  const handleSubmit = async () => {
    const { host_type, host, privileges, ...values } = form.getFieldsValue(true)
    const features = databaseFeatures(find(values.server_id).type)
    try {
      // 引擎不支持的字段不提交
      await database.userCreate({
        ...values,
        host: accountHost(features, { host_type, host }),
        privileges: features.access === 'grant' ? privileges : [],
      })
    } finally {
      // 失败时账号可能已创建，授权的库不存在时会自动创建
      void queryClient.invalidateQueries({ queryKey: ['database', 'userList'] })
      void queryClient.invalidateQueries({ queryKey: ['database', 'list'] })
    }
    message.success($gettext('Created successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={initial}>
      <Form.Item name="server_id" label={$gettext('Server')} rules={[{ required: true }]}>
        <Select
          placeholder={$gettext('Select server')}
          options={servers.map(({ id, type, name }) => ({
            label: <ServerLabel type={type} name={name} />,
            value: id,
          }))}
          onChange={handleServerChange}
        />
      </Form.Item>
      <UserFields servers={servers} />
      <Form.Item name="remark" label={$gettext('Remark')}>
        <Input.TextArea rows={2} />
      </Form.Item>
      <ModalFooter okText={$gettext('Create')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}

function UserFields({ servers }: { servers: any[] }) {
  const serverId = Form.useWatch('server_id')
  const server = servers.find((item) => item.id === serverId)

  return (
    <>
      <NewAccountFields host={databaseFeatures(server?.type).host} />
      <PrivilegesField server={server} />
    </>
  )
}
