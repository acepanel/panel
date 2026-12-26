import { Form, Input } from 'antd'

import file from '@/api/panel/file'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { useTaskQueueStore } from '@/stores'
import { message } from '@/utils/feedback'
import { checkName, joinPath } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

interface DownloadModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 保存到的目录 */
  path: string
}

/** 从链接下载文件到当前目录 */
export default function DownloadModal({ open, onOpenChange, path }: DownloadModalProps) {
  return (
    <AppModal open={open} onOpenChange={onOpenChange} size="sm" title={$gettext('Remote Download')}>
      <DownloadForm dir={path} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

/** 取链接的最后一段作文件名，无法识别时为空 */
const nameFromUrl = (url: string) => {
  try {
    const name = new URL(url).pathname.split('/').pop()!
    return decodeURIComponent(name).replace(/[~!@#$%^&*()+=[\]{}|;:'",<>?/]/g, '-')
  } catch {
    return ''
  }
}

interface DownloadModel {
  url: string
  path: string
}

function DownloadForm({ dir, onClose }: { dir: string; onClose: () => void }) {
  const [form] = Form.useForm<DownloadModel>()

  const handleValuesChange = ({ url }: Partial<DownloadModel>) => {
    const name = url && nameFromUrl(url)
    if (name) form.setFieldValue('path', name)
  }

  const handleSubmit = async () => {
    const { url, path }: DownloadModel = form.getFieldsValue(true)
    if (!checkName(path)) {
      message.error($gettext('Invalid name'))
      return
    }
    const task = await file.remoteDownload(joinPath(dir, path), url)
    onClose()
    useTaskQueueStore.getState().add(task)
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{ url: '', path: '' }}
      onValuesChange={handleValuesChange}
    >
      <Form.Item name="url" label={$gettext('Download URL')} rules={[{ required: true }]}>
        <Input type="url" />
      </Form.Item>
      <Form.Item name="path" label={$gettext('Save as')} rules={[{ required: true }]}>
        <Input />
      </Form.Item>
      <ModalFooter okText={$gettext('Download')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
