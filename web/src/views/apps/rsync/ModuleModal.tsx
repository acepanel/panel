import { Form, Input, Switch } from 'antd'

import rsync from '@/api/apps/rsync'
import PasswordInput from '@/components/common/PasswordInput'
import PathPicker from '@/components/common/PathPicker'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { generateRandomString } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

interface ModuleModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 编辑时传入的列表行 */
  module?: any
  onSaved: () => void
}

export default function ModuleModal({ open, onOpenChange, module, onSaved }: ModuleModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      title={
        module ? `${$gettext('Module Configuration')} - ${module.name}` : $gettext('Add Module')
      }
    >
      <ModuleForm module={module} onSaved={onSaved} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const defaultModel = () => ({
  name: '',
  path: '/opt/ace',
  comment: '',
  auth_user: '',
  secret: generateRandomString(16),
  hosts_allow: '0.0.0.0/0',
  read_only: false,
})

interface ModuleFormProps extends Pick<ModuleModalProps, 'module' | 'onSaved'> {
  onClose: () => void
}

function ModuleForm({ module, onSaved, onClose }: ModuleFormProps) {
  const [form] = Form.useForm<ReturnType<typeof defaultModel>>()

  const handleSubmit = async () => {
    const values = form.getFieldsValue(true)
    if (module) await rsync.updateModule(module.name, values)
    else await rsync.addModule(values)
    onSaved()
    message.success(module ? $gettext('Saved successfully') : $gettext('Added successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={module ?? defaultModel()}>
      {!module && (
        <Form.Item
          name="name"
          label={$gettext('Name')}
          rules={[{ required: true }]}
          extra={$gettext('Name cannot contain Chinese characters')}
        >
          <Input />
        </Form.Item>
      )}
      <Form.Item name="path" label={$gettext('Directory')} rules={[{ required: true }]}>
        <PathPicker dir placeholder={$gettext('Please enter absolute path')} />
      </Form.Item>
      <FormGrid columns={2}>
        <Form.Item name="auth_user" label={$gettext('User')} rules={[{ required: true }]}>
          <Input placeholder={$gettext('Enter module username')} />
        </Form.Item>
        <Form.Item name="secret" label={$gettext('Password')} rules={[{ required: true }]}>
          <PasswordInput placeholder={$gettext('Enter module password')} />
        </Form.Item>
        <Form.Item
          name="hosts_allow"
          label={$gettext('Host')}
          extra={$gettext('Enter allowed hosts, separate multiple hosts with spaces')}
        >
          <Input />
        </Form.Item>
        <Form.Item name="read_only" label={$gettext('Read Only')}>
          <Switch />
        </Form.Item>
      </FormGrid>
      <Form.Item name="comment" label={$gettext('Comment')}>
        <Input placeholder={$gettext('Enter comments')} />
      </Form.Item>
      <ModalFooter
        okText={module ? $gettext('Save and Restart') : $gettext('Add')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}
