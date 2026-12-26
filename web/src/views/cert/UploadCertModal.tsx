import { Form } from 'antd'

import cert from '@/api/panel/cert'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import { certListKey } from './certs'
import UploadFields from './UploadFields'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 上传后返回新证书 */
  onUploaded: (row: any) => void
}

export default function UploadCertModal({ open, onOpenChange, onUploaded }: Props) {
  return (
    <AppModal open={open} onOpenChange={onOpenChange} title={$gettext('Upload Certificate')}>
      <UploadForm onUploaded={onUploaded} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const defaultModel = { cert: '', key: '', cert_path: '', key_path: '' }

interface UploadFormProps extends Pick<Props, 'onUploaded'> {
  onClose: () => void
}

function UploadForm({ onUploaded, onClose }: UploadFormProps) {
  const [form] = Form.useForm<typeof defaultModel>()

  const handleSubmit = async () => {
    const uploaded = await cert.certUpload(form.getFieldsValue(true))
    void queryClient.invalidateQueries({ queryKey: certListKey })
    message.success($gettext('Created successfully'))
    onClose()
    onUploaded(uploaded)
  }

  return (
    <Form form={form} layout="vertical" initialValues={defaultModel}>
      <UploadFields />
      <ModalFooter okText={$gettext('Upload')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
