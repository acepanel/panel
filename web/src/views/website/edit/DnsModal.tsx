import { Alert, Form, Select } from 'antd'

import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { $gettext } from '@/utils/gettext'

interface ContentProps {
  options: { label: string; value: number }[]
  onSubmit: (dnsId: number) => void
  onClose: () => void
}

interface Props extends Omit<ContentProps, 'onClose'> {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function DnsModal({ open, onOpenChange, ...props }: Props) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={$gettext('Select DNS Provider')}
    >
      <Content {...props} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

function Content({ options, onSubmit, onClose }: ContentProps) {
  const [form] = Form.useForm<{ dns: number }>()

  return (
    <Form form={form} layout="vertical">
      <Alert
        showIcon
        type="warning"
        className="mb-4"
        title={$gettext(
          'Your website contains wildcard domains (e.g. *.example.com), which require DNS verification to issue certificates.',
        )}
      />
      <Form.Item name="dns" label={$gettext('DNS')} rules={[{ required: true }]}>
        <Select options={options} placeholder={$gettext('Select DNS for certificate issuance')} />
      </Form.Item>
      <ModalFooter
        okText={$gettext('Issue')}
        onOk={() => onSubmit(form.getFieldValue('dns'))}
        onCancel={onClose}
      />
    </Form>
  )
}
