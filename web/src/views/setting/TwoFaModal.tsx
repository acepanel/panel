import { useQuery } from '@tanstack/react-query'
import { Flex, Form, Image, Input, Typography } from 'antd'

import user from '@/api/panel/user'
import AppModal from '@/components/system/AppModal'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { usePx } from '@/design/scale'
import { useResponsive } from '@/hooks/useResponsive'
import { message } from '@/utils/feedback'
import { $gettext, $pgettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: any
}

export default function TwoFaModal({ open, onOpenChange, item }: Props) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={`${$gettext('Enable 2FA')} - ${item?.username}`}
    >
      <Content id={item?.id} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

function Content({ id, onClose }: { id: number; onClose: () => void }) {
  const [form] = Form.useForm<{ code: string }>()
  const { isMobile } = useResponsive()
  const px = usePx()
  const { data, error, refetch } = useQuery({
    queryKey: ['user', 'generateTwoFA', id],
    queryFn: () => muteAlert(() => user.generateTwoFA(id)),
    // 每次请求都会换新密钥，切换标签页回来不能重取
    staleTime: Infinity,
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />

  const handleUpdate = async () => {
    await user.updateTwoFA(id, form.getFieldsValue(true).code, data.secret)
    void queryClient.invalidateQueries({ queryKey: ['user', 'list'] })
    message.success($gettext('Enabled successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ code: '' }}>
      <Flex gap="large" align="center" className="mb-6 max-md:flex-col">
        <Image
          width={px(200)}
          src={`data:image/png;base64,${data.img}`}
          alt={$gettext('QR Code')}
        />
        <Flex vertical gap="small" className="min-w-0 flex-1">
          <span>{$gettext('Scan the QR code with your 2FA app and enter the code below')}</span>
          <Typography.Text type="secondary">
            {$gettext('If you cannot scan the QR code, please enter the URL below in your 2FA app')}
          </Typography.Text>
          <Typography.Link
            copyable
            href={data.url}
            target="_blank"
            rel="noreferrer"
            className="break-all"
          >
            {data.url}
          </Typography.Link>
          <Typography.Text type="secondary">{$pgettext('2fa', 'Secret Key')}</Typography.Text>
          <Typography.Text copyable className="font-mono break-all">
            {data.secret}
          </Typography.Text>
        </Flex>
      </Flex>
      <Form.Item name="code" label={$gettext('2FA Code')} rules={[{ required: true }]}>
        <Input
          autoFocus={!isMobile}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder={$gettext('Enter the code')}
        />
      </Form.Item>
      <ModalFooter okText={$gettext('Enable')} onOk={handleUpdate} onCancel={onClose} />
    </Form>
  )
}
