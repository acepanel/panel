import { Alert, Form, Input, Switch } from 'antd'

import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { useRetained } from '@/hooks/useRetained'
import { $gettext } from '@/utils/gettext'

import { useImagePull } from './hooks/useImagePull'
import ImagePullProgress from './ImagePullProgress'

export type PullModel = ReturnType<typeof defaultModel>

const defaultModel = (name = '') => ({ name, auth: false, username: '', password: '' })

interface ImagePullModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 传入时打开即拉取，镜像名不可改 */
  image?: string
  onSuccess: () => void
  /** 转到后台，由调用方提交任务，完成后关闭 */
  onBackground: (model: PullModel) => unknown
  onCancel?: () => void
}

/** 拉取期间只能经按钮关闭 */
export default function ImagePullModal({
  open,
  onOpenChange,
  image,
  onSuccess,
  onBackground,
  onCancel,
}: ImagePullModalProps) {
  const pull = useImagePull(() => {
    onOpenChange(false)
    onSuccess()
  })

  const handleCancel = () => {
    pull.reset()
    onOpenChange(false)
    onCancel?.()
  }

  const handleBackground = async (model: PullModel) => {
    await onBackground(model)
    pull.reset()
    onOpenChange(false)
  }

  return (
    <AppModal
      open={open}
      onOpenChange={handleCancel}
      size="sm"
      title={$gettext('Pull Image')}
      closable={!pull.pulling}
      keyboard={!pull.pulling}
    >
      <Content image={image} pull={pull} onBackground={handleBackground} onCancel={handleCancel} />
    </AppModal>
  )
}

interface ContentProps {
  image?: string
  pull: ReturnType<typeof useImagePull>
  onBackground: (model: PullModel) => Promise<void>
  onCancel: () => void
}

function Content({ image, pull, onBackground, onCancel }: ContentProps) {
  const [form] = Form.useForm<PullModel>()

  const handlePull = () => {
    const { name, auth, username, password }: PullModel = form.getFieldsValue(true)
    void pull.start(name, auth ? { username, password } : undefined)
  }

  useRetained(() => {
    if (image) handlePull()
    return () => {}
  })

  return (
    <Form form={form} layout="vertical" initialValues={defaultModel(image)}>
      {pull.pulling ? (
        <>
          <ImagePullProgress {...pull} name={form.getFieldValue('name')} />
          <ModalFooter
            okText={$gettext('Background')}
            // 后台创建容器时由 Docker 拉取，不带认证
            okButtonProps={{ disabled: !!image && form.getFieldValue('auth') }}
            onOk={() => onBackground(form.getFieldsValue(true))}
            onCancel={onCancel}
          />
        </>
      ) : (
        <>
          {pull.error && (
            <Alert showIcon type="error" className="mb-4 wrap-anywhere" title={pull.error} />
          )}
          <Form.Item
            name="name"
            label={$gettext('Image Name')}
            rules={[{ required: true, message: $gettext('Please enter image name') }]}
          >
            <Input readOnly={!!image} placeholder={$gettext('docker.io/php:8.3-fpm')} />
          </Form.Item>
          <Form.Item name="auth" label={$gettext('Authentication')}>
            <Switch />
          </Form.Item>
          <AuthFields />
          <ModalFooter
            okText={pull.error ? $gettext('Retry') : $gettext('Pull Image')}
            onOk={handlePull}
            onCancel={onCancel}
          />
        </>
      )}
    </Form>
  )
}

function AuthFields() {
  const auth = Form.useWatch('auth')
  if (!auth) return null

  return (
    <FormGrid columns={2}>
      <Form.Item name="username" label={$gettext('Username')} rules={[{ required: true }]}>
        <Input placeholder={$gettext('Enter username')} />
      </Form.Item>
      <Form.Item name="password" label={$gettext('Password')} rules={[{ required: true }]}>
        <Input.Password autoComplete="new-password" placeholder={$gettext('Enter password')} />
      </Form.Item>
    </FormGrid>
  )
}
