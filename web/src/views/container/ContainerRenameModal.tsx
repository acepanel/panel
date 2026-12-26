import { Form, Input } from 'antd'

import container from '@/api/panel/container'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

interface ContainerRenameModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  id: string
  name: string
}

export default function ContainerRenameModal({
  open,
  onOpenChange,
  id,
  name,
}: ContainerRenameModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={`${$gettext('Rename')} - ${name}`}
    >
      <RenameForm id={id} name={name} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

interface RenameFormProps {
  id: string
  name: string
  onClose: () => void
}

function RenameForm({ id, name, onClose }: RenameFormProps) {
  const [form] = Form.useForm<{ name: string }>()

  const handleSubmit = async () => {
    await container.containerRename(id, form.getFieldsValue(true).name)
    void queryClient.invalidateQueries({ queryKey: ['container', 'containerList'] })
    message.success($gettext('Rename successful'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ name }}>
      <Form.Item name="name" label={$gettext('New Name')} rules={[{ required: true }]}>
        <Input placeholder={$gettext('Enter new name')} />
      </Form.Item>
      <ModalFooter okText={$gettext('Rename')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
