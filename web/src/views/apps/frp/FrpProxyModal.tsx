import { Form, Input, InputNumber, Select, Switch } from 'antd'

import frp from '@/api/apps/frp'
import KeyValueEditor from '@/components/common/KeyValueEditor'
import ListInput from '@/components/common/ListInput'
import PasswordInput from '@/components/common/PasswordInput'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'
import { requiredList } from '@/utils/rules'

import ProxyAdvancedFields from './ProxyAdvancedFields'
import {
  defaultModel,
  fromProxy,
  isHTTPAuth,
  isPortForward,
  isSecret,
  isVhost,
  toPayload,
  usedPanels,
  type ProxyModel,
} from './proxyModel'
import { refreshItems, type ItemModalProps } from './shared'

export default function FrpProxyModal({ open, onOpenChange, editItem }: ItemModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={editItem ? `${$gettext('Edit Proxy')} - ${editItem.name}` : $gettext('Add Proxy')}
    >
      <ProxyForm proxy={editItem} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const typeOptions = toOptions(['tcp', 'udp', 'http', 'https', 'tcpmux', 'stcp', 'sudp', 'xtcp'])

function ProxyForm({ proxy, onClose }: { proxy?: any; onClose: () => void }) {
  const [form] = Form.useForm<ProxyModel>()
  const initial = proxy ? fromProxy(proxy) : defaultModel()

  const handleSubmit = async () => {
    const payload = toPayload(form.getFieldsValue(true))
    await (proxy ? frp.updateProxy(payload.name, payload) : frp.addProxy(payload))
    void refreshItems('proxies')
    message.success(proxy ? $gettext('Saved successfully') : $gettext('Added successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={initial}>
      <FormGrid columns={2}>
        <Form.Item
          name="name"
          label={$gettext('Name')}
          rules={[{ required: true }]}
          extra={$gettext('Unique name, letters, digits, dot, underscore and hyphen only')}
        >
          <Input disabled={!!proxy} />
        </Form.Item>
        <Form.Item name="type" label={$gettext('Type')}>
          <Select options={typeOptions} />
        </Form.Item>
        <TypeFields />
        <Form.Item name="enabled" label={$gettext('Enabled')}>
          <Switch />
        </Form.Item>
      </FormGrid>
      <ProxyAdvancedFields initialPanels={usedPanels(initial)} />
      <ModalFooter
        okText={proxy ? $gettext('Save and Restart') : $gettext('Add')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

function TypeFields() {
  const type = Form.useWatch('type')
  const plugin = Form.useWatch(['plugin', 'type'], { preserve: true })
  // 自定义域名与子域名至少填一项
  const subdomain = Form.useWatch('subdomain')

  return (
    <>
      {!plugin && (
        <>
          <Form.Item name="local_ip" label={$gettext('Local Address (localIP)')}>
            <Input placeholder="127.0.0.1" />
          </Form.Item>
          <Form.Item
            name="local_port"
            label={$gettext('Local Port (localPort)')}
            rules={[{ required: true }]}
          >
            <InputNumber className="w-full" min={1} max={65535} />
          </Form.Item>
        </>
      )}
      {isPortForward(type) && (
        <Form.Item
          name="remote_port"
          label={$gettext('Remote Port (remotePort)')}
          extra={$gettext('0 means frps assigns a random port')}
        >
          <InputNumber className="w-full" min={0} max={65535} />
        </Form.Item>
      )}
      {isVhost(type) && (
        <>
          <Form.Item
            name="custom_domains"
            className="col-span-full"
            label={$gettext('Custom Domains (customDomains)')}
            dependencies={['subdomain']}
            rules={subdomain ? [] : [requiredList()]}
          >
            <ListInput placeholder="web01.yourdomain.com" />
          </Form.Item>
          <Form.Item
            name="subdomain"
            label={$gettext('Subdomain (subdomain)')}
            extra={$gettext('Requires subDomainHost on frps')}
          >
            <Input />
          </Form.Item>
        </>
      )}
      {isHTTPAuth(type) && (
        <>
          <Form.Item name="http_user" label={$gettext('HTTP Username (httpUser)')}>
            <Input />
          </Form.Item>
          <Form.Item name="http_password" label={$gettext('HTTP Password (httpPassword)')}>
            <PasswordInput />
          </Form.Item>
          <Form.Item name="route_by_http_user" label={$gettext('Route By User (routeByHTTPUser)')}>
            <Input />
          </Form.Item>
        </>
      )}
      {type === 'http' && <HTTPFields />}
      {type === 'tcpmux' && (
        <Form.Item name="multiplexer" label={$gettext('Multiplexer (multiplexer)')}>
          <Input placeholder="httpconnect" />
        </Form.Item>
      )}
      {isSecret(type) && (
        <>
          <Form.Item
            name="secret_key"
            label={$gettext('Secret Key (secretKey)')}
            extra={$gettext('Visitors must use the same secret key')}
          >
            <PasswordInput />
          </Form.Item>
          <Form.Item
            name="allow_users"
            className="col-span-full"
            label={$gettext('Allowed Users (allowUsers)')}
            extra={$gettext('* means all users')}
          >
            <ListInput placeholder="*" />
          </Form.Item>
        </>
      )}
    </>
  )
}

function HTTPFields() {
  const headerProps = {
    keyPlaceholder: $gettext('Header Name'),
    valuePlaceholder: $gettext('Header Value'),
    separator: ':',
  }

  return (
    <>
      <Form.Item
        name="locations"
        className="col-span-full"
        label={$gettext('Locations (locations)')}
      >
        <ListInput placeholder="/" />
      </Form.Item>
      <Form.Item
        name="host_header_rewrite"
        className="col-span-full"
        label={$gettext('Host Header Rewrite (hostHeaderRewrite)')}
      >
        <Input placeholder="example.com" />
      </Form.Item>
      <Form.Item
        name="request_headers"
        className="col-span-full"
        label={$gettext('Request Headers (requestHeaders)')}
      >
        <KeyValueEditor {...headerProps} />
      </Form.Item>
      <Form.Item
        name="response_headers"
        className="col-span-full"
        label={$gettext('Response Headers (responseHeaders)')}
      >
        <KeyValueEditor {...headerProps} />
      </Form.Item>
    </>
  )
}
