import { Alert, Form, Input, InputNumber, Select, Space, Switch } from 'antd'
import { useState } from 'react'

import notify from '@/api/panel/notify'
import DynamicTags from '@/components/common/DynamicTags'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import SubmitButton from '@/components/system/SubmitButton'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import { requiredList } from '@/utils/rules'

import { defaultChannel, fromChannel, type ChannelModel } from './models'

interface ChannelModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 修改时传入的列表行 */
  channel?: any
  /** 新建成功后触发，此时弹窗不一定已关闭 */
  onCreated?: (id: number) => void
}

export default function ChannelModal({
  open,
  onOpenChange,
  channel,
  onCreated,
}: ChannelModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={
        channel ? [$gettext('Edit Channel'), channel.name].join(' - ') : $gettext('Add Channel')
      }
    >
      <ChannelForm channel={channel} onCreated={onCreated} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const defaultPorts: Record<string, number> = { ssl: 465, starttls: 587, none: 25 }

const required = [{ required: true }]

interface ChannelFormProps extends Pick<ChannelModalProps, 'channel' | 'onCreated'> {
  onClose: () => void
}

function ChannelForm({ channel, onCreated, onClose }: ChannelFormProps) {
  const [form] = Form.useForm<ChannelModel>()
  // 新建后测试失败时弹窗不关，再次保存按编辑处理
  const [id, setId] = useState<number | undefined>(channel?.id)
  const [testError, setTestError] = useState('')

  const save = async (): Promise<number> => {
    const values: ChannelModel = form.getFieldsValue(true)
    const created = id === undefined
    const saved: number = created ? (await notify.createChannel(values)).id : id
    if (created) setId(saved)
    else await notify.updateChannel(saved, values)
    await queryClient.invalidateQueries({ queryKey: ['notify'] })
    if (created) onCreated?.(saved)
    return saved
  }

  const handleSubmit = async () => {
    await save()
    message.success($gettext('Saved successfully'))
    onClose()
  }

  const handleTest = async () => {
    setTestError('')
    const saved = await save()
    try {
      await muteAlert(() => notify.testChannel(saved))
    } catch (error) {
      setTestError((error as Error).message)
      message.success($gettext('Saved successfully'))
      return
    }
    message.success($gettext('Test notification sent'))
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={channel ? fromChannel(channel) : defaultChannel()}
    >
      <FormGrid columns={2}>
        <Form.Item name="name" label={$gettext('Name')} rules={required}>
          <Input placeholder={$gettext('Channel name')} />
        </Form.Item>
        <Form.Item name="type" label={$gettext('Type')} rules={required}>
          <Select options={[{ label: $gettext('SMTP Email'), value: 'smtp' }]} />
        </Form.Item>
        <SmtpFields />
        <Form.Item name="enabled" label={$gettext('Enabled')}>
          <Switch />
        </Form.Item>
      </FormGrid>
      {testError && (
        <Alert showIcon type="error" className="mb-4 whitespace-pre-wrap" title={testError} />
      )}
      <ModalFooter
        okText={id === undefined ? $gettext('Add') : $gettext('Save')}
        onOk={handleSubmit}
        onCancel={onClose}
        extra={
          // 先保存再发送
          <SubmitButton type="default" htmlType="button" onSubmit={handleTest}>
            {$gettext('Save and Test')}
          </SubmitButton>
        }
      />
    </Form>
  )
}

function SmtpFields() {
  const form = Form.useFormInstance()
  const from = Form.useWatch(['config', 'from'])

  return (
    <>
      <Form.Item name={['config', 'host']} label={$gettext('SMTP Server')} rules={required}>
        <Input placeholder="smtp.example.com" />
      </Form.Item>
      <Form.Item label={$gettext('Encryption')} required>
        <Space.Compact block>
          <Form.Item name={['config', 'encryption']} noStyle>
            <Select
              className="flex-1"
              options={[
                { label: $gettext('SSL/TLS (465)'), value: 'ssl' },
                { label: $gettext('STARTTLS (587)'), value: 'starttls' },
                { label: $gettext('None (25)'), value: 'none' },
              ]}
              onChange={(encryption: string) =>
                form.setFieldValue(['config', 'port'], defaultPorts[encryption])
              }
            />
          </Form.Item>
          <Form.Item name={['config', 'port']} noStyle rules={required}>
            <InputNumber className="w-24" min={1} max={65535} controls={false} />
          </Form.Item>
        </Space.Compact>
      </Form.Item>
      {/* 匿名投递没有用户名，此时发件人必填 */}
      <Form.Item
        name={['config', 'username']}
        label={$gettext('Username')}
        rules={[{ required: !from }]}
      >
        <Input autoComplete="off" placeholder={$gettext('Login account')} />
      </Form.Item>
      <Form.Item
        name={['config', 'password']}
        label={$gettext('Password')}
        extra={$gettext('Login password or authorization code')}
      >
        <Input.Password autoComplete="new-password" />
      </Form.Item>
      <Form.Item name={['config', 'from']} label={$gettext('Sender')}>
        <Input placeholder={$gettext('Defaults to the username')} />
      </Form.Item>
      <Form.Item name={['config', 'from_name']} label={$gettext('Sender Name')}>
        <Input placeholder="AcePanel" />
      </Form.Item>
      <Form.Item
        name={['config', 'to']}
        label={$gettext('Recipients')}
        rules={[requiredList()]}
        className="col-span-full"
      >
        <DynamicTags placeholder="admin@example.com" />
      </Form.Item>
      <Form.Item name={['config', 'skip_verify']} label={$gettext('Skip Cert Verify')}>
        <Switch />
      </Form.Item>
    </>
  )
}
