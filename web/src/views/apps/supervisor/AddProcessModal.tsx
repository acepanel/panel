import { Form, Input, InputNumber } from 'antd'

import supervisor from '@/api/apps/supervisor'
import PathPicker from '@/components/common/PathPicker'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

interface AddProcessModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}

export default function AddProcessModal({ open, onOpenChange, onSaved }: AddProcessModalProps) {
  return (
    <AppModal open={open} onOpenChange={onOpenChange} title={$gettext('Add Process')}>
      <AddForm onSaved={onSaved} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

interface AddFormProps extends Pick<AddProcessModalProps, 'onSaved'> {
  onClose: () => void
}

function AddForm({ onSaved, onClose }: AddFormProps) {
  const [form] = Form.useForm()

  const handleSubmit = async () => {
    await supervisor.createProcess(form.getFieldsValue(true))
    onSaved()
    message.success($gettext('Added successfully'))
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{ name: '', user: 'www', path: '', command: '', num: 1 }}
    >
      <Form.Item
        name="name"
        label={$gettext('Name')}
        rules={[{ required: true }]}
        extra={$gettext('Name cannot contain Chinese characters')}
      >
        <Input />
      </Form.Item>
      <Form.Item
        name="command"
        label={$gettext('Start Command')}
        rules={[{ required: true }]}
        extra={$gettext('Please enter absolute path for files in start command')}
      >
        <Input />
      </Form.Item>
      <Form.Item
        name="path"
        label={$gettext('Working Directory')}
        rules={[{ required: true }]}
        extra={$gettext('Please enter absolute path for working directory')}
      >
        <PathPicker dir />
      </Form.Item>
      <FormGrid columns={2}>
        <Form.Item
          name="user"
          label={$gettext('Run As User')}
          rules={[{ required: true }]}
          extra={$gettext('Usually www is sufficient')}
        >
          <Input />
        </Form.Item>
        <Form.Item name="num" label={$gettext('Number of Processes')} rules={[{ required: true }]}>
          <InputNumber className="w-full" min={1} />
        </Form.Item>
      </FormGrid>
      <ModalFooter okText={$gettext('Add')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
