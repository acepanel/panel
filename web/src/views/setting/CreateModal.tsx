import { Form, Input } from 'antd'

import user from '@/api/panel/user'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import PasswordField from './PasswordField'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function CreateModal({ open, onOpenChange }: Props) {
  return (
    <AppModal open={open} onOpenChange={onOpenChange} size="sm" title={$gettext('Create User')}>
      <CreateForm onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const defaultModel = { username: '', password: '', email: '' }

function CreateForm({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm<typeof defaultModel>()

  const handleCreate = async () => {
    const { username, password, email } = form.getFieldsValue(true)
    await user.create(username, password, email)
    void queryClient.invalidateQueries({ queryKey: ['user', 'list'] })
    message.success($gettext('Created successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={defaultModel}>
      <Form.Item name="username" label={$gettext('Username')} rules={[{ required: true }]}>
        <Input autoComplete="off" placeholder={$gettext('Enter user name')} />
      </Form.Item>
      <PasswordField />
      <Form.Item
        name="email"
        label={$gettext('Email')}
        rules={[{ required: true }, { type: 'email' }]}
      >
        <Input placeholder={$gettext('Enter user email')} />
      </Form.Item>
      <ModalFooter okText={$gettext('Create')} onOk={handleCreate} onCancel={onClose} />
    </Form>
  )
}
