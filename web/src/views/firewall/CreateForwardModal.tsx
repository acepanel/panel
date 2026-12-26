import { Form, Input, InputNumber, Radio } from 'antd'

import firewall from '@/api/panel/firewall'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import { protocolOptions } from './shared'

interface CreateForwardModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function CreateForwardModal({ open, onOpenChange }: CreateForwardModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={$gettext('Create Forwarding')}
    >
      <CreateForm onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const defaultModel = { protocol: 'tcp', port: 8080, target_ip: '127.0.0.1', target_port: 80 }

function CreateForm({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm<typeof defaultModel>()

  const handleCreate = async () => {
    await firewall.createForward(form.getFieldsValue(true))
    void queryClient.invalidateQueries({ queryKey: ['firewall', 'forwards'] })
    message.success($gettext('Created successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={defaultModel}>
      <FormGrid columns={2}>
        <Form.Item name="port" label={$gettext('Source Port')} rules={[{ required: true }]}>
          <InputNumber className="w-full" min={1} max={65535} placeholder="8080" />
        </Form.Item>
        <Form.Item name="protocol" label={$gettext('Transport Protocol')}>
          <Radio.Group optionType="button" options={protocolOptions} />
        </Form.Item>
        <Form.Item
          name="target_ip"
          label={$gettext('Target IP')}
          rules={[{ required: true, whitespace: true }]}
        >
          <Input placeholder="127.0.0.1" />
        </Form.Item>
        <Form.Item name="target_port" label={$gettext('Target Port')} rules={[{ required: true }]}>
          <InputNumber className="w-full" min={1} max={65535} placeholder="80" />
        </Form.Item>
      </FormGrid>
      <ModalFooter okText={$gettext('Create')} onOk={handleCreate} onCancel={onClose} />
    </Form>
  )
}
