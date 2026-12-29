import { Form } from 'antd'

import user from '@/api/panel/user'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { useUserStore } from '@/stores'
import { $gettext } from '@/utils/gettext'

import PasswordField from './PasswordField'
import { relogin } from './relogin'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** 修改当前登录用户的密码 */
export default function PasswordModal({ open, onOpenChange }: Props) {
  const username = useUserStore((state) => state.username)

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={`${$gettext('Change Password')} - ${username}`}
    >
      <PasswordForm onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

function PasswordForm({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm<{ password: string }>()

  const handleUpdate = async () => {
    await user.updatePassword(useUserStore.getState().id, form.getFieldsValue(true).password)
    onClose()
    await relogin()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ password: '' }}>
      <PasswordField />
      <ModalFooter onOk={handleUpdate} onCancel={onClose} />
    </Form>
  )
}
