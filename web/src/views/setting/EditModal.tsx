import { Form, Input } from 'antd'
import { useState } from 'react'

import user from '@/api/panel/user'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { useUserStore } from '@/stores'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import PasswordField from './PasswordField'
import { relogin } from './relogin'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: any
}

export default function EditModal({ open, onOpenChange, item }: Props) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={`${$gettext('Edit User')} - ${item?.username}`}
    >
      <EditForm item={item} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

function EditForm({ item: { id, ...item }, onClose }: { item: any; onClose: () => void }) {
  const [form] = Form.useForm<{ username: string; email: string; password: string }>()
  // 三项各有接口，记下已提交的，失败重试时不重复提交
  const [saved, setSaved] = useState<{ username: string; email: string }>({
    username: item.username,
    email: item.email,
  })

  const handleSave = async () => {
    const { username, email, password } = form.getFieldsValue(true)
    const isSelf = useUserStore.getState().id === id
    const refresh = () => void queryClient.invalidateQueries({ queryKey: ['user', 'list'] })

    if (username !== saved.username) {
      await user.updateUsername(id, username)
      setSaved((prev) => ({ ...prev, username }))
      if (isSelf) useUserStore.getState().set({ id, username })
      refresh()
    }
    if (email !== saved.email) {
      await user.updateEmail(id, email)
      setSaved((prev) => ({ ...prev, email }))
      refresh()
    }
    if (password) await user.updatePassword(id, password)

    onClose()
    if (password && isSelf) await relogin()
    else message.success($gettext('Saved successfully'))
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{ username: item.username, email: item.email, password: '' }}
    >
      <Form.Item name="username" label={$gettext('Username')} rules={[{ required: true }]}>
        <Input autoComplete="off" placeholder={$gettext('Enter user name')} />
      </Form.Item>
      <Form.Item
        name="email"
        label={$gettext('Email')}
        // 原来就没有邮箱的可以不填
        rules={[{ required: !!item.email }, { type: 'email' }]}
      >
        <Input placeholder={$gettext('Enter user email')} />
      </Form.Item>
      <PasswordField optional />
      <ModalFooter onOk={handleSave} onCancel={onClose} />
    </Form>
  )
}
