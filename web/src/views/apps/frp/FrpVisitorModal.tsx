import { Collapse, Form, Input, InputNumber, Select, Switch } from 'antd'

import frp from '@/api/apps/frp'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'

import EncryptionFields from './EncryptionFields'
import { optionalSelectProps, refreshItems, type ItemModalProps } from './shared'

export default function FrpVisitorModal({ open, onOpenChange, editItem }: ItemModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      title={editItem ? `${$gettext('Edit Visitor')} - ${editItem.name}` : $gettext('Add Visitor')}
    >
      <VisitorForm visitor={editItem} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const defaultModel = () => ({
  name: '',
  type: 'stcp',
  enabled: true,
  server_user: '',
  server_name: '',
  secret_key: '',
  bind_addr: '127.0.0.1',
  bind_port: null as number | null,
  protocol: '',
  keep_tunnel_open: false,
  max_retries_an_hour: null as number | null,
  min_retry_interval: null as number | null,
  fallback_to: '',
  fallback_timeout_ms: null as number | null,
  transport: { use_encryption: false, use_compression: false },
})

type Model = ReturnType<typeof defaultModel>

const typeOptions = toOptions(['stcp', 'sudp', 'xtcp'])
const protocolOptions = toOptions(['quic', 'kcp'])

// 未设置的数值后端返回 0
const fromVisitor = (visitor: any): Model => {
  const base = defaultModel()
  return {
    ...base,
    ...visitor,
    enabled: visitor.enabled !== false,
    max_retries_an_hour: visitor.max_retries_an_hour || null,
    min_retry_interval: visitor.min_retry_interval || null,
    fallback_timeout_ms: visitor.fallback_timeout_ms || null,
    transport: { ...base.transport, ...visitor.transport },
  }
}

// 只提交当前类型用得上的字段，避免写出 frp 不认识的配置
const toPayload = (model: Model) => {
  const payload: Record<string, any> = {
    name: model.name,
    type: model.type,
    enabled: model.enabled,
    server_user: model.server_user,
    server_name: model.server_name,
    secret_key: model.secret_key,
    bind_addr: model.bind_addr,
    bind_port: model.bind_port ?? 0,
  }

  if (model.transport.use_encryption || model.transport.use_compression) {
    payload.transport = model.transport
  }

  if (model.type === 'xtcp') {
    payload.protocol = model.protocol
    payload.keep_tunnel_open = model.keep_tunnel_open
    payload.max_retries_an_hour = model.max_retries_an_hour ?? 0
    payload.min_retry_interval = model.min_retry_interval ?? 0
    payload.fallback_to = model.fallback_to
    payload.fallback_timeout_ms = model.fallback_timeout_ms ?? 0
  }

  return payload
}

function VisitorForm({ visitor, onClose }: { visitor?: any; onClose: () => void }) {
  const [form] = Form.useForm<Model>()

  const handleSubmit = async () => {
    const payload = toPayload(form.getFieldsValue(true))
    await (visitor ? frp.updateVisitor(payload.name, payload) : frp.addVisitor(payload))
    void refreshItems('visitors')
    message.success(visitor ? $gettext('Saved successfully') : $gettext('Added successfully'))
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={visitor ? fromVisitor(visitor) : defaultModel()}
    >
      <FormGrid columns={2}>
        <Form.Item
          name="name"
          label={$gettext('Name')}
          rules={[{ required: true }]}
          extra={$gettext('Unique name, letters, digits, dot, underscore and hyphen only')}
        >
          <Input disabled={!!visitor} />
        </Form.Item>
        <Form.Item name="type" label={$gettext('Type')}>
          <Select options={typeOptions} />
        </Form.Item>
        <Form.Item
          name="server_name"
          label={$gettext('Target Proxy (serverName)')}
          rules={[{ required: true }]}
        >
          <Input placeholder={$gettext('Name of the proxy to visit')} />
        </Form.Item>
        <Form.Item name="server_user" label={$gettext('Target User (serverUser)')}>
          <Input placeholder={$gettext('Defaults to the current user')} />
        </Form.Item>
        <Form.Item name="secret_key" label={$gettext('Secret Key (secretKey)')}>
          <Input.Password
            autoComplete="new-password"
            placeholder={$gettext('Must match the target proxy')}
          />
        </Form.Item>
        <Form.Item name="bind_addr" label={$gettext('Bind Address (bindAddr)')}>
          <Input placeholder="127.0.0.1" />
        </Form.Item>
        <Form.Item
          name="bind_port"
          label={$gettext('Bind Port (bindPort)')}
          rules={[{ required: true }]}
          extra={$gettext('-1 means do not bind, only accept redirected connections')}
        >
          <InputNumber className="w-full" min={-1} max={65535} />
        </Form.Item>
        <XTCPFields />
        <Form.Item name="enabled" label={$gettext('Enabled')}>
          <Switch />
        </Form.Item>
      </FormGrid>
      <Collapse
        items={[
          {
            key: 'transport',
            label: $gettext('Transport'),
            children: (
              <FormGrid columns={2} flush>
                <EncryptionFields />
              </FormGrid>
            ),
          },
        ]}
      />
      <ModalFooter
        okText={visitor ? $gettext('Save and Restart') : $gettext('Add')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

function XTCPFields() {
  const type = Form.useWatch('type')
  const keepTunnelOpen = Form.useWatch('keep_tunnel_open', { preserve: true })
  if (type !== 'xtcp') return null

  return (
    <>
      <Form.Item name="protocol" label={$gettext('Protocol (protocol)')} {...optionalSelectProps}>
        <Select allowClear options={protocolOptions} />
      </Form.Item>
      <Form.Item name="keep_tunnel_open" label={$gettext('Keep Tunnel Open (keepTunnelOpen)')}>
        <Switch />
      </Form.Item>
      {keepTunnelOpen && (
        <>
          <Form.Item
            name="max_retries_an_hour"
            label={$gettext('Max Retries Per Hour (maxRetriesAnHour)')}
          >
            <InputNumber className="w-full" min={1} placeholder={$gettext('e.g. 8')} />
          </Form.Item>
          <Form.Item
            name="min_retry_interval"
            label={$gettext('Min Retry Interval (minRetryInterval)')}
          >
            <InputNumber className="w-full" min={1} placeholder={$gettext('e.g. 90')} />
          </Form.Item>
        </>
      )}
      <Form.Item name="fallback_to" label={$gettext('Fallback To (fallbackTo)')}>
        <Input placeholder={$gettext('Name of the visitor to fall back to')} />
      </Form.Item>
      <Form.Item
        name="fallback_timeout_ms"
        label={$gettext('Fallback Timeout (fallbackTimeoutMs)')}
      >
        <InputNumber className="w-full" min={1} placeholder={$gettext('e.g. 500')} />
      </Form.Item>
    </>
  )
}
