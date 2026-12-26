import { Form, Switch } from 'antd'

import fail2ban from '@/api/apps/fail2ban'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

import { ThresholdFields } from './AddJailModal'

interface EditJailModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 列表行 */
  jail: any
  onSaved: () => void
}

export default function EditJailModal({ open, onOpenChange, jail, onSaved }: EditJailModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      title={`${$gettext('Edit Rule')} - ${jail?.name}`}
    >
      <EditForm jail={jail} onSaved={onSaved} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const fromJail = ({ name, enabled, max_retry, find_time, ban_time }: any) => ({
  name,
  enabled,
  max_retry,
  find_time,
  ban_time,
})

interface EditFormProps extends Pick<EditJailModalProps, 'jail' | 'onSaved'> {
  onClose: () => void
}

function EditForm({ jail, onSaved, onClose }: EditFormProps) {
  const [form] = Form.useForm()

  const handleSubmit = async () => {
    await fail2ban.update(jail.name, form.getFieldsValue(true))
    onSaved()
    message.success($gettext('Saved successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={fromJail(jail)}>
      <Form.Item
        name="enabled"
        label={$gettext('Enabled')}
        extra={$gettext(
          'The protected port, filter and log path are derived when the rule is created and are kept as-is here. To change them, delete and re-add the rule.',
        )}
      >
        <Switch />
      </Form.Item>
      <ThresholdFields names={['max_retry', 'find_time', 'ban_time']} />
      <ModalFooter onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
