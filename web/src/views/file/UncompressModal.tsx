import { Checkbox, Form } from 'antd'
import { useRef } from 'react'

import api from '@/api/panel/file'
import PathPicker from '@/components/common/PathPicker'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { useTaskQueueStore } from '@/stores'
import { message } from '@/utils/feedback'
import { checkPath, dirname } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

interface UncompressModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 压缩包路径 */
  file: string
  /** 缺省解压到的目录 */
  path: string
}

export default function UncompressModal({ open, onOpenChange, file, path }: UncompressModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={$gettext('Uncompress - %{ file }', { file })}
    >
      <UncompressForm file={file} path={path} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const isInSitesDir = (path: string) => `${path}/`.startsWith('/opt/ace/sites/')

interface Model {
  path: string
  setPermission: boolean
}

interface UncompressFormProps {
  file: string
  path: string
  onClose: () => void
}

function UncompressForm({ file, path, onClose }: UncompressFormProps) {
  const [form] = Form.useForm<Model>()
  const inSites = useRef(isInSitesDir(path))

  // 进出网站目录时改回对应的缺省值，其余时候保留手动勾选
  const handleValuesChange = (changed: Partial<Model>) => {
    if (changed.path === undefined) return
    const next = isInSitesDir(changed.path)
    if (next === inSites.current) return
    inSites.current = next
    form.setFieldValue('setPermission', next)
  }

  const handleSubmit = async () => {
    const values: Model = form.getFieldsValue(true)
    if (!values.path.startsWith('/') || !checkPath(values.path.slice(1))) {
      message.error($gettext('Invalid path'))
      return
    }
    const task = await api.unCompress(file, values.path, values.setPermission)
    onClose()
    useTaskQueueStore.getState().add(task)
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{ path, setPermission: isInSitesDir(path) }}
      onValuesChange={handleValuesChange}
    >
      <Form.Item name="path" label={$gettext('Uncompress to')}>
        <PathPicker dir fallback={dirname(file)} />
      </Form.Item>
      <Form.Item name="setPermission" valuePropName="checked">
        <Checkbox>{$gettext('Set www permissions after uncompressing')}</Checkbox>
      </Form.Item>
      <ModalFooter okText={$gettext('Uncompress')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
