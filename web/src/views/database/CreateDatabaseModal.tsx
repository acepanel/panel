import { Form, Input, Select, Switch } from 'antd'
import { useState } from 'react'

import database from '@/api/panel/database'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { databaseFeatures, type DatabaseFeatures } from '@/utils/database'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import { AccountInput, NewAccountFields } from './AccountFields'
import { accountHost, defaultAccount, defaultHostType, defaultServer, fillDefault } from './helpers'

interface CreateDatabaseModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  type: string
  /** 该类型的服务器 */
  servers: any[]
}

export default function CreateDatabaseModal({
  open,
  onOpenChange,
  type,
  servers,
}: CreateDatabaseModalProps) {
  return (
    <AppModal open={open} onOpenChange={onOpenChange} title={$gettext('Create Database')}>
      <CreateForm
        features={databaseFeatures(type)}
        servers={servers}
        onClose={() => onOpenChange(false)}
      />
    </AppModal>
  )
}

const defaultModel = (server?: any) => ({
  server_id: (server?.id ?? null) as number | null,
  name: '',
  create_user: true,
  ...defaultAccount(server),
  comment: '',
})

interface CreateFormProps {
  features: DatabaseFeatures
  servers: any[]
  onClose: () => void
}

function CreateForm({ features, servers, onClose }: CreateFormProps) {
  const [form] = Form.useForm<ReturnType<typeof defaultModel>>()
  const [initial] = useState(() => defaultModel(defaultServer(servers)))

  const handleServerChange = (id: number) => {
    const server = servers.find((server) => server.id === id)
    fillDefault(form, 'host_type', defaultHostType(server))
  }

  // 新用户名跟随库名
  const handleNameChange = (name: string) => {
    if (form.getFieldValue('create_user')) fillDefault(form, 'username', name)
  }

  const handleSubmit = async () => {
    const { create_user, password, host_type, host, comment, ...values } = form.getFieldsValue(true)
    try {
      await database.create({
        ...values,
        create_user,
        password: create_user ? password : '',
        host: accountHost(features, { host_type, host }),
        ...(features.comment && { comment }),
      })
    } finally {
      // 失败时库或用户可能已创建
      void queryClient.invalidateQueries({ queryKey: ['database', 'list'] })
      void queryClient.invalidateQueries({ queryKey: ['database', 'userList'] })
    }
    message.success($gettext('Created successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={initial}>
      <FormGrid columns={2}>
        <Form.Item name="server_id" label={$gettext('Server')} rules={[{ required: true }]}>
          <Select
            placeholder={$gettext('Select server')}
            options={servers.map((server) => ({ label: server.name, value: server.id }))}
            onChange={handleServerChange}
          />
        </Form.Item>
        <Form.Item name="name" label={$gettext('Database Name')} rules={[{ required: true }]}>
          <Input
            placeholder={$gettext('Enter database name')}
            onChange={(e) => handleNameChange(e.target.value)}
          />
        </Form.Item>
      </FormGrid>
      <Form.Item name="create_user" label={$gettext('Create User')}>
        <Switch
          onChange={(checked) =>
            form.setFieldValue('username', checked ? form.getFieldValue('name') : '')
          }
        />
      </Form.Item>
      <UserFields features={features} />
      {features.comment && (
        <Form.Item name="comment" label={$gettext('Comment')}>
          <Input />
        </Form.Item>
      )}
      <ModalFooter okText={$gettext('Create')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}

function UserFields({ features }: { features: DatabaseFeatures }) {
  const createUser = Form.useWatch('create_user')
  const serverId = Form.useWatch('server_id')
  const isOwner = features.access === 'owner'

  if (!createUser) {
    return (
      <Form.Item name="username" label={isOwner ? $gettext('Owner') : $gettext('Authorized User')}>
        <AccountInput
          serverId={serverId}
          placeholder={
            isOwner
              ? $gettext('Enter owner username (leave empty to keep it with the server account)')
              : $gettext('Enter authorized username (leave empty for no authorization)')
          }
        />
      </Form.Item>
    )
  }
  return <NewAccountFields host={features.host} />
}
