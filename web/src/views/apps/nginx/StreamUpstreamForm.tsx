import { Form, Select } from 'antd'

import type nginx from '@/api/apps/nginx'
import DurationInput from '@/components/common/DurationInput'
import DynamicTags from '@/components/common/DynamicTags'
import PairInput, { type Pair } from '@/components/common/PairInput'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { SECOND } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import { StreamNameField } from './StreamList'

interface UpstreamModel {
  name: string
  algo: string
  /** 地址和附加参数 */
  servers: Pair[]
  resolver: string[]
  /** 纳秒 */
  resolver_timeout: number
}

const toModel = (row?: any): UpstreamModel => ({
  name: row?.name ?? '',
  algo: row?.algo ?? '',
  // 新建时先给一个空行
  servers: row
    ? Object.entries<string>(row.servers ?? {}).map(([key, value]) => ({ key, value }))
    : [{ key: '', value: '' }],
  resolver: row?.resolver ?? [],
  resolver_timeout: row?.resolver_timeout || 5 * SECOND,
})

interface StreamUpstreamFormProps {
  api: typeof nginx
  slug: string
  /** 新建时为空 */
  upstream?: any
  onClose: () => void
}

export default function StreamUpstreamForm({
  api,
  slug,
  upstream,
  onClose,
}: StreamUpstreamFormProps) {
  const [form] = Form.useForm<UpstreamModel>()

  const handleSubmit = async () => {
    const values: UpstreamModel = form.getFieldsValue(true)
    const servers = values.servers
      .map(({ key, value }) => [key.trim(), value.trim()])
      .filter(([address]) => address)
    const data = { ...values, servers: Object.fromEntries(servers) }
    if (upstream) await api.stream.updateUpstream(upstream.name, data)
    else await api.stream.createUpstream(data)
    void queryClient.invalidateQueries({ queryKey: [slug, 'listUpstreams'] })
    message.success(upstream ? $gettext('Saved successfully') : $gettext('Added successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={toModel(upstream)}>
      <FormGrid columns={2}>
        <StreamNameField />
        <Form.Item name="algo" label={$gettext('Load Balancing Algorithm')}>
          <Select
            options={[
              { label: $gettext('Round Robin (Default)'), value: '' },
              { label: 'least_conn', value: 'least_conn' },
              { label: 'ip_hash', value: 'ip_hash' },
              { label: 'hash $remote_addr', value: 'hash $remote_addr' },
              { label: 'random', value: 'random' },
              { label: 'least_time connect', value: 'least_time connect' },
              { label: 'least_time first_byte', value: 'least_time first_byte' },
            ]}
          />
        </Form.Item>
      </FormGrid>
      <Form.Item
        name="servers"
        label={$gettext('Servers')}
        rules={[
          {
            required: true,
            validator: (_, servers: UpstreamModel['servers']) =>
              servers.some(({ key }) => key.trim())
                ? Promise.resolve()
                : Promise.reject(new Error($gettext('Please add at least one server'))),
          },
        ]}
      >
        <PairInput
          keyPlaceholder={$gettext('Server address, e.g. 127.0.0.1:3306')}
          valuePlaceholder={$gettext('Options (optional), e.g. weight=5 backup')}
          separator=""
        />
      </Form.Item>
      <Form.Item name="resolver" label={$gettext('DNS Resolver')}>
        <DynamicTags placeholder={$gettext('e.g., 8.8.8.8')} />
      </Form.Item>
      <ResolverTimeout />
      <ModalFooter
        okText={upstream ? $gettext('Save') : $gettext('Add')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

function ResolverTimeout() {
  const resolver = Form.useWatch('resolver')
  if (!resolver?.length) return null
  return (
    <Form.Item name="resolver_timeout" label={$gettext('Resolver Timeout')}>
      <DurationInput min={1} max={3600} />
    </Form.Item>
  )
}
