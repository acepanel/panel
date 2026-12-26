import { Form, Input, InputNumber, Select, Switch } from 'antd'

import KeyValueEditor from '@/components/common/KeyValueEditor'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'
import type { WebServerFeatures } from '@/utils/webserver'

import type { ProxyRule } from './setting'

type Cache = NonNullable<ProxyRule['cache']>

// 单一有效期的服务器，后端记在默认可缓存的状态码下
const TTL_CODES = '200 301'

export const defaultCache = (features: WebServerFeatures): Cache => ({
  valid:
    features.proxyCache === 'ttl' ? { [TTL_CODES]: '10m' } : { '200 302': '10m', '404': '10s' },
  no_cache_conditions: [],
  use_stale: [],
  background_update: false,
  lock: false,
  min_uses: 0,
  methods: [],
  key: '',
})

interface Props {
  value: Cache
  onChange: (value: Cache) => void
  features: WebServerFeatures
}

export default function ProxyCacheFields({ value, onChange, features }: Props) {
  const patch = (next: Partial<Cache>) => onChange({ ...value, ...next })

  if (features.proxyCache === 'ttl') {
    return (
      <Form.Item
        className="mb-0"
        label={$gettext('Cache Valid')}
        extra={$gettext(
          'Applies when the backend sets no expiration; URLs with a query string are cached only if the backend sets one',
        )}
      >
        <Input
          value={value.valid[TTL_CODES] ?? ''}
          placeholder={$gettext('Duration, e.g., 10m, 1h, 1d')}
          onChange={({ target }) =>
            patch({ valid: target.value ? { [TTL_CODES]: target.value } : {} })
          }
        />
      </Form.Item>
    )
  }

  return (
    <FormGrid columns={4} flush>
      <Form.Item className="md:col-span-4" label={$gettext('Cache Valid')}>
        <KeyValueEditor
          value={value.valid}
          keyPlaceholder={$gettext('Status codes, e.g., 200 302 or any')}
          valuePlaceholder={$gettext('Duration, e.g., 10m, 1h, 1d')}
          addButtonText={$gettext('Add Cache Valid Rule')}
          onChange={(valid) => patch({ valid })}
        />
      </Form.Item>
      <Form.Item className="md:col-span-2" label={$gettext('No Cache Conditions')}>
        <Select
          mode="tags"
          value={value.no_cache_conditions}
          options={toOptions([
            '$cookie_nocache',
            '$arg_nocache',
            '$http_pragma',
            '$http_authorization',
            '$http_cache_control',
          ])}
          placeholder={$gettext('Select or enter conditions')}
          onChange={(no_cache_conditions) => patch({ no_cache_conditions })}
        />
      </Form.Item>
      <Form.Item className="md:col-span-2" label={$gettext('Use Stale')}>
        <Select
          mode="multiple"
          value={value.use_stale}
          options={toOptions([
            'error',
            'timeout',
            'updating',
            'http_500',
            'http_502',
            'http_503',
            'http_504',
          ])}
          placeholder={$gettext('When to use stale cache')}
          onChange={(use_stale) => patch({ use_stale })}
        />
      </Form.Item>
      <Form.Item label={$gettext('Background Update')}>
        <Switch
          checked={value.background_update}
          onChange={(background_update) => patch({ background_update })}
        />
      </Form.Item>
      <Form.Item label={$gettext('Cache Lock')}>
        <Switch checked={value.lock} onChange={(lock) => patch({ lock })} />
      </Form.Item>
      <Form.Item label={$gettext('Min Uses')}>
        <InputNumber
          className="w-full"
          value={value.min_uses || null}
          min={0}
          max={100}
          placeholder={$gettext('Default')}
          onChange={(min_uses) => patch({ min_uses: min_uses ?? 0 })}
        />
      </Form.Item>
      <Form.Item label={$gettext('Cache Methods')}>
        <Select
          mode="multiple"
          value={value.methods}
          options={toOptions(['GET', 'HEAD', 'POST'])}
          placeholder={$gettext('Default: GET HEAD')}
          onChange={(methods) => patch({ methods })}
        />
      </Form.Item>
      <Form.Item className="md:col-span-4" label={$gettext('Cache Key')}>
        <Input
          value={value.key}
          placeholder={$gettext('Custom cache key, e.g., $scheme$host$request_uri')}
          onChange={(e) => patch({ key: e.target.value })}
        />
      </Form.Item>
    </FormGrid>
  )
}
