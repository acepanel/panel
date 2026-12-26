import { Form, Input, InputNumber, Select, Typography } from 'antd'
import { memo } from 'react'

import DurationInput from '@/components/common/DurationInput'
import DynamicTags from '@/components/common/DynamicTags'
import KeyValueEditor from '@/components/common/KeyValueEditor'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'

import { isServersMissing, type RuleProps, type Upstream } from './setting'

interface Props extends RuleProps<Upstream> {
  /** 标出没填的服务器 */
  showErrors: boolean
}

export function UpstreamSummary({ value }: { value: Upstream }) {
  return (
    <>
      <span className="shrink-0 truncate font-semibold max-md:max-w-full md:max-w-1/2">
        {value.name}
      </span>
      <Typography.Text type="secondary" className="min-w-0 truncate">
        {Object.keys(value.servers ?? {}).join(', ')}
      </Typography.Text>
    </>
  )
}

export default memo(function UpstreamCard({ value, editor, features, showErrors }: Props) {
  const patch = (next: Partial<Upstream>) => editor.patch(value._id, next)
  const invalid = showErrors && isServersMissing(value)

  return (
    <>
      <FormGrid columns={2}>
        <Form.Item label={$gettext('Upstream name')}>
          <Input value={value.name} onChange={(e) => patch({ name: e.target.value })} />
        </Form.Item>
        {features.upstreamAlgos.length > 1 && (
          <Form.Item label={$gettext('Load Balancing Algorithm')}>
            <Select
              value={value.algo}
              // 纯算法名不翻译
              options={features.upstreamAlgos.map((algo) => ({
                label: algo || $gettext('Round Robin (default)'),
                value: algo,
              }))}
              onChange={(algo) => patch({ algo })}
            />
          </Form.Item>
        )}
        {features.upstreamKeepalive && (
          <Form.Item label={$gettext('Keepalive Connections')}>
            <InputNumber
              className="w-full"
              value={value.keepalive || null}
              min={0}
              max={1000}
              placeholder={$gettext('Disabled')}
              onChange={(keepalive) => patch({ keepalive: keepalive ?? 0 })}
            />
          </Form.Item>
        )}
        {features.resolver && (
          <Form.Item label={$gettext('DNS Resolver')}>
            <DynamicTags
              value={value.resolver}
              placeholder={$gettext('e.g., 8.8.8.8')}
              onChange={(resolver) => patch({ resolver })}
            />
          </Form.Item>
        )}
        {features.resolver && !!value.resolver?.length && (
          <Form.Item label={$gettext('Resolver Timeout')}>
            <DurationInput
              value={value.resolver_timeout}
              min={1}
              max={3600}
              onChange={(resolver_timeout) => patch({ resolver_timeout })}
            />
          </Form.Item>
        )}
      </FormGrid>
      <Form.Item
        required
        className="mb-0"
        label={$gettext('Backend Servers')}
        validateStatus={invalid ? 'error' : undefined}
        help={invalid && $gettext('This field is required')}
      >
        {features.upstreamOptions === 'none' ? (
          // 不支持附加参数时只编辑地址
          <DynamicTags
            value={Object.keys(value.servers ?? {})}
            placeholder={$gettext('Server address, e.g., 127.0.0.1:8080')}
            onChange={(addresses) =>
              patch({ servers: Object.fromEntries(addresses.map((address) => [address, ''])) })
            }
          />
        ) : (
          <KeyValueEditor
            value={value.servers}
            keyPlaceholder={$gettext('Server address, e.g., 127.0.0.1:8080')}
            valuePlaceholder={
              features.upstreamOptions === 'weight'
                ? $gettext('Options, e.g., weight=5')
                : $gettext('Options, e.g., weight=5 backup')
            }
            addButtonText={$gettext('Add Server')}
            separator=""
            onChange={(servers) => patch({ servers })}
          />
        )}
      </Form.Item>
    </>
  )
})
