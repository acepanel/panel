import { Form, Input } from 'antd'

import DynamicInput from '@/components/common/DynamicInput'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'

import { format, isIP } from './rules'

export default function NetworkFields() {
  return (
    <>
      <FormGrid columns={2}>
        <Form.Item
          name="hostname"
          label={$gettext('Hostname')}
          extra={$gettext('Optional, auto-generated if empty')}
        >
          {/* HOST_NAME_MAX 为 64，超长时容器无法启动 */}
          <Input maxLength={64} />
        </Form.Item>
        <Form.Item
          name="static_ip"
          label={$gettext('Static IP')}
          extra={$gettext('Optional, requires a custom network with a subnet')}
          rules={[format(isIP)]}
        >
          <Input />
        </Form.Item>
      </FormGrid>
      <Form.Item
        name="network_aliases"
        label={$gettext('Network Aliases')}
        extra={$gettext('Only for custom networks')}
      >
        <DynamicInput />
      </Form.Item>
      <Form.Item name="dns" label={$gettext('DNS Servers')}>
        <DynamicInput>
          {(_, __, index) => (
            <Form.Item name={['dns', index]} className="mb-0" rules={[format(isIP)]}>
              <Input placeholder={$gettext('e.g., 8.8.8.8')} />
            </Form.Item>
          )}
        </DynamicInput>
      </Form.Item>
      <Form.Item name="extra_hosts" label={$gettext('Extra Hosts')}>
        <DynamicInput>
          {(_, __, index) => (
            <Form.Item
              name={['extra_hosts', index]}
              className="mb-0"
              rules={[format((text) => /^[^:=\s]+[:=]\S+$/.test(text))]}
            >
              <Input placeholder={$gettext('e.g., example.com:192.168.1.10')} />
            </Form.Item>
          )}
        </DynamicInput>
      </Form.Item>
    </>
  )
}
