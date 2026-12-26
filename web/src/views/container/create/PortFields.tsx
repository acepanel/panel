import { Checkbox, Form, Input, Select, Typography } from 'antd'

import DynamicInput from '@/components/common/DynamicInput'
import { $gettext } from '@/utils/gettext'

import { parseRange, type ContainerModel, type Port } from './model'
import { format, isIP, required } from './rules'

export default function PortFields() {
  const publishAll = Form.useWatch('publish_all_ports')
  const filled = Form.useWatch((values: ContainerModel) => values.ports?.length > 0)

  return (
    <Form.Item label={$gettext('Port Mapping')}>
      <Form.Item name="publish_all_ports" valuePropName="checked" className="mb-1">
        <Checkbox>{$gettext('Expose All')}</Checkbox>
      </Form.Item>
      {publishAll ? (
        <Typography.Text type="secondary">
          {$gettext(
            'All exposed ports in the image will be automatically mapped to random host ports.',
          )}
        </Typography.Text>
      ) : (
        <Form.Item
          name="ports"
          className="mb-0"
          extra={filled && $gettext('Enter a port or a range, e.g., 8000-8010')}
        >
          <DynamicInput<Port>
            onCreate={() => ({ host: '', host_port: '80', container_port: '80', protocol: 'tcp' })}
          >
            {(_, __, index) => <PortRow index={index} />}
          </DynamicInput>
        </Form.Item>
      )}
    </Form.Item>
  )
}

function PortRow({ index }: { index: number }) {
  const form = Form.useFormInstance()
  const isRange = format((text) => !!parseRange(text))
  // 主机与容器的端口一一对应
  const sameLength = format((text) => {
    const target = parseRange(text)
    const source = parseRange(form.getFieldValue(['ports', index, 'host_port']))
    return !target || !source || target[1] - target[0] === source[1] - source[0]
  }, $gettext('The host and container port ranges must have the same length'))

  return (
    // 手机上 IP 与协议一行，两个端口一行
    <div className="grid grid-cols-2 items-start gap-2 max-md:pb-2 md:flex">
      <Form.Item
        name={['ports', index, 'host']}
        className="mb-0 max-md:order-first md:w-48"
        rules={[format(isIP)]}
      >
        <Input placeholder={$gettext('IP (optional)')} />
      </Form.Item>
      <Form.Item
        name={['ports', index, 'host_port']}
        className="mb-0 min-w-0 flex-1"
        rules={[required(), isRange]}
      >
        <Input prefix={<PortLabel text={$gettext('Host')} />} />
      </Form.Item>
      <Form.Item
        name={['ports', index, 'container_port']}
        className="mb-0 min-w-0 flex-1"
        dependencies={[['ports', index, 'host_port']]}
        rules={[required(), isRange, sameLength]}
      >
        <Input prefix={<PortLabel text={$gettext('Container')} />} />
      </Form.Item>
      <Form.Item name={['ports', index, 'protocol']} className="mb-0 max-md:order-first md:w-24">
        <Select
          options={[
            { label: 'TCP', value: 'tcp' },
            { label: 'UDP', value: 'udp' },
          ]}
        />
      </Form.Item>
    </div>
  )
}

function PortLabel({ text }: { text: string }) {
  return <Typography.Text type="secondary">{text}</Typography.Text>
}
