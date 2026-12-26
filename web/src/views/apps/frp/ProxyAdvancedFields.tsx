import { Collapse, Form, Input, InputNumber, Select } from 'antd'

import KeyValueEditor from '@/components/common/KeyValueEditor'
import PasswordInput from '@/components/common/PasswordInput'
import PathPicker from '@/components/common/PathPicker'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'

import EncryptionFields from './EncryptionFields'
import { canLoadBalance, pluginFields, type PluginField } from './proxyModel'
import { optionalSelectProps } from './shared'

const proxyProtocolOptions = toOptions(['v1', 'v2'])
const healthCheckOptions = toOptions(['tcp', 'http'])
const pluginOptions = toOptions(Object.keys(pluginFields))

export default function ProxyAdvancedFields({ initialPanels }: { initialPanels: string[] }) {
  const type = Form.useWatch('type')

  return (
    <Collapse
      defaultActiveKey={initialPanels}
      items={[
        {
          key: 'transport',
          label: $gettext('Transport'),
          children: <TransportFields type={type} />,
        },
        canLoadBalance(type) && {
          key: 'load-balancer',
          label: $gettext('Load Balancer'),
          children: (
            <FormGrid columns={2} flush>
              <Form.Item
                name={['load_balancer', 'group']}
                label={$gettext('Group (loadBalancer.group)')}
              >
                <Input />
              </Form.Item>
              <Form.Item
                name={['load_balancer', 'group_key']}
                label={$gettext('Group Key (loadBalancer.groupKey)')}
              >
                <Input />
              </Form.Item>
            </FormGrid>
          ),
        },
        {
          key: 'health-check',
          label: $gettext('Health Check'),
          children: <HealthCheckFields />,
        },
        { key: 'plugin', label: $gettext('Plugin'), children: <PluginFields /> },
        {
          key: 'metadata',
          label: $gettext('Metadata'),
          children: (
            <div className="-mb-6">
              <Form.Item name="metadatas" label={$gettext('Metadatas (metadatas)')}>
                <KeyValueEditor addButtonText={$gettext('Add Metadata')} />
              </Form.Item>
              <Form.Item name="annotations" label={$gettext('Annotations (annotations)')}>
                <KeyValueEditor addButtonText={$gettext('Add Annotation')} />
              </Form.Item>
            </div>
          ),
        },
      ].filter((item) => !!item)}
    />
  )
}

function TransportFields({ type }: { type: string }) {
  return (
    <FormGrid columns={2} flush>
      <EncryptionFields />
      <Form.Item
        name={['transport', 'bandwidth_limit']}
        label={$gettext('Bandwidth Limit (transport.bandwidthLimit)')}
      >
        <Input placeholder="1MB" />
      </Form.Item>
      <Form.Item
        name={['transport', 'bandwidth_limit_mode']}
        label={$gettext('Limit Side (transport.bandwidthLimitMode)')}
        {...optionalSelectProps}
      >
        <Select
          allowClear
          options={[
            { label: $gettext('Client'), value: 'client' },
            { label: $gettext('Server'), value: 'server' },
          ]}
        />
      </Form.Item>
      {['tcp', 'https'].includes(type) && (
        <Form.Item
          name={['transport', 'proxy_protocol_version']}
          label={$gettext('Proxy Protocol (transport.proxyProtocolVersion)')}
          {...optionalSelectProps}
        >
          <Select allowClear options={proxyProtocolOptions} />
        </Form.Item>
      )}
    </FormGrid>
  )
}

function HealthCheckFields() {
  const type = Form.useWatch(['health_check', 'type'])

  return (
    <FormGrid columns={2} flush>
      <Form.Item
        name={['health_check', 'type']}
        label={$gettext('Type (healthCheck.type)')}
        {...optionalSelectProps}
      >
        <Select allowClear options={healthCheckOptions} />
      </Form.Item>
      {type && (
        <>
          <Form.Item
            name={['health_check', 'timeout_seconds']}
            label={$gettext('Timeout Seconds (healthCheck.timeoutSeconds)')}
          >
            <InputNumber className="w-full" min={1} placeholder={$gettext('e.g. 3')} />
          </Form.Item>
          <Form.Item
            name={['health_check', 'max_failed']}
            label={$gettext('Max Failed (healthCheck.maxFailed)')}
          >
            <InputNumber className="w-full" min={1} placeholder={$gettext('e.g. 3')} />
          </Form.Item>
          <Form.Item
            name={['health_check', 'interval_seconds']}
            label={$gettext('Interval Seconds (healthCheck.intervalSeconds)')}
          >
            <InputNumber className="w-full" min={1} placeholder={$gettext('e.g. 10')} />
          </Form.Item>
        </>
      )}
      {type === 'http' && (
        <Form.Item name={['health_check', 'path']} label={$gettext('Path (healthCheck.path)')}>
          <Input placeholder="/status" />
        </Form.Item>
      )}
    </FormGrid>
  )
}

function PluginFields() {
  const type = Form.useWatch(['plugin', 'type'])
  const has = (field: PluginField) => pluginFields[type]?.includes(field)

  return (
    <FormGrid columns={2} flush>
      <Form.Item
        name={['plugin', 'type']}
        label={$gettext('Type (plugin.type)')}
        extra={$gettext('When a plugin is used, the local address and port are ignored.')}
        {...optionalSelectProps}
      >
        <Select allowClear options={pluginOptions} />
      </Form.Item>
      {has('unix_path') && (
        <Form.Item
          name={['plugin', 'unix_path']}
          className="col-span-full"
          label={$gettext('Socket Path (unixPath)')}
          rules={[{ required: true }]}
        >
          <PathPicker dir={false} placeholder="/var/run/docker.sock" />
        </Form.Item>
      )}
      {has('local_addr') && (
        <Form.Item
          name={['plugin', 'local_addr']}
          label={$gettext('Local Address (localAddr)')}
          rules={[{ required: true }]}
        >
          <Input placeholder="127.0.0.1:80" />
        </Form.Item>
      )}
      {has('local_path') && (
        <Form.Item
          name={['plugin', 'local_path']}
          className="col-span-full"
          label={$gettext('Local Path (localPath)')}
          rules={[{ required: true }]}
        >
          <PathPicker dir placeholder="/var/www/blog" />
        </Form.Item>
      )}
      {has('strip_prefix') && (
        <Form.Item name={['plugin', 'strip_prefix']} label={$gettext('Strip Prefix (stripPrefix)')}>
          <Input />
        </Form.Item>
      )}
      {has('host_header_rewrite') && (
        <Form.Item
          name={['plugin', 'host_header_rewrite']}
          label={$gettext('Host Header Rewrite (hostHeaderRewrite)')}
        >
          <Input />
        </Form.Item>
      )}
      {has('crt_path') && (
        <Form.Item
          name={['plugin', 'crt_path']}
          className="col-span-full"
          label={$gettext('Certificate (crtPath)')}
        >
          <PathPicker dir={false} />
        </Form.Item>
      )}
      {has('key_path') && (
        <Form.Item
          name={['plugin', 'key_path']}
          className="col-span-full"
          label={$gettext('Private Key (keyPath)')}
        >
          <PathPicker dir={false} />
        </Form.Item>
      )}
      {has('http_user') && (
        <Form.Item name={['plugin', 'http_user']} label={$gettext('Username (httpUser)')}>
          <Input />
        </Form.Item>
      )}
      {has('http_password') && (
        <Form.Item name={['plugin', 'http_password']} label={$gettext('Password (httpPassword)')}>
          <PasswordInput />
        </Form.Item>
      )}
      {has('username') && (
        <Form.Item name={['plugin', 'username']} label={$gettext('Username (username)')}>
          <Input />
        </Form.Item>
      )}
      {has('password') && (
        <Form.Item name={['plugin', 'password']} label={$gettext('Password (password)')}>
          <PasswordInput />
        </Form.Item>
      )}
    </FormGrid>
  )
}
