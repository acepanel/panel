import { useQuery } from '@tanstack/react-query'
import { Form, Input, InputNumber, Switch } from 'antd'

import type nginx from '@/api/apps/nginx'
import PathPicker from '@/components/common/PathPicker'
import SuggestInput from '@/components/common/SuggestInput'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { SECOND } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import { StreamNameField } from './StreamList'

// Go time.Duration 在 JSON 中以纳秒表示

/** 两个超时的单位是秒 */
const toModel = (row?: any) => ({
  name: row?.name ?? '',
  listen: row?.listen ?? '',
  udp: row?.udp ?? false,
  proxy_pass: row?.proxy_pass ?? '',
  proxy_protocol: row?.proxy_protocol ?? false,
  proxy_timeout: (row?.proxy_timeout ?? 0) / SECOND,
  proxy_connect_timeout: (row?.proxy_connect_timeout ?? 0) / SECOND,
  ssl: row?.ssl ?? false,
  ssl_certificate: row?.ssl_certificate ?? '',
  ssl_certificate_key: row?.ssl_certificate_key ?? '',
})

type ServerModel = ReturnType<typeof toModel>

interface StreamServerFormProps {
  api: typeof nginx
  slug: string
  /** 新建时为空 */
  server?: any
  onClose: () => void
}

export default function StreamServerForm({ api, slug, server, onClose }: StreamServerFormProps) {
  const [form] = Form.useForm<ServerModel>()
  const { data: upstreams } = useQuery<{ name: string }[]>({
    queryKey: [slug, 'listUpstreams'],
    queryFn: () => api.stream.listUpstreams(),
  })

  const handleSubmit = async () => {
    const values: ServerModel = form.getFieldsValue(true)
    const data = {
      ...values,
      proxy_timeout: values.proxy_timeout * SECOND,
      proxy_connect_timeout: values.proxy_connect_timeout * SECOND,
    }
    if (server) await api.stream.updateServer(server.name, data)
    else await api.stream.createServer(data)
    void queryClient.invalidateQueries({ queryKey: [slug, 'listServers'] })
    message.success(server ? $gettext('Saved successfully') : $gettext('Added successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={toModel(server)}>
      <FormGrid columns={2}>
        <StreamNameField />
        <Form.Item name="listen" label={$gettext('Listen Address')} rules={[{ required: true }]}>
          <Input placeholder={$gettext('e.g. 12345 or 0.0.0.0:12345')} />
        </Form.Item>
        <Form.Item
          name="proxy_pass"
          label={$gettext('Proxy Pass')}
          rules={[{ required: true }]}
          className="col-span-full"
        >
          <SuggestInput
            filter
            options={(upstreams ?? []).map(({ name }) => ({ value: name }))}
            placeholder={$gettext('e.g. 127.0.0.1:3306 or upstream_name')}
          />
        </Form.Item>
        <Form.Item name="udp" label={$gettext('UDP Protocol')}>
          <Switch />
        </Form.Item>
        <Form.Item name="proxy_protocol" label={$gettext('Proxy Protocol')}>
          <Switch />
        </Form.Item>
        <Form.Item name="proxy_timeout" label={$gettext('Proxy Timeout (seconds)')}>
          <InputNumber className="w-full" min={0} />
        </Form.Item>
        <Form.Item name="proxy_connect_timeout" label={$gettext('Connect Timeout (seconds)')}>
          <InputNumber className="w-full" min={0} />
        </Form.Item>
        <Form.Item name="ssl" label={$gettext('Enable SSL')} className="col-span-full">
          <Switch />
        </Form.Item>
        <CertificateFields />
      </FormGrid>
      <ModalFooter
        okText={server ? $gettext('Save') : $gettext('Add')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

function CertificateFields() {
  if (!Form.useWatch('ssl')) return null
  return (
    <>
      <Form.Item
        name="ssl_certificate"
        label={$gettext('SSL Certificate Path')}
        rules={[{ required: true }]}
        className="col-span-full"
      >
        <PathPicker dir={false} placeholder={$gettext('e.g. /path/to/cert.pem')} />
      </Form.Item>
      <Form.Item
        name="ssl_certificate_key"
        label={$gettext('SSL Private Key Path')}
        rules={[{ required: true }]}
        className="col-span-full"
      >
        <PathPicker dir={false} placeholder={$gettext('e.g. /path/to/key.pem')} />
      </Form.Item>
    </>
  )
}
