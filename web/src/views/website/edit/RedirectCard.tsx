import { ArrowRightOutlined } from '@ant-design/icons'
import { Form, Input, Select, Switch, Tag } from 'antd'
import { memo } from 'react'

import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'

import type { Redirect, RuleProps } from './setting'

const typeOptions = () => [
  { label: $gettext('URL Redirect'), value: 'url' },
  { label: $gettext('Host Redirect'), value: 'host' },
  { label: $gettext('404 Redirect'), value: '404' },
]

export function RedirectSummary({ value }: { value: Redirect }) {
  return (
    <>
      <Tag className="shrink-0">
        {typeOptions().find((option) => option.value === value.type)?.label ?? value.type}
      </Tag>
      {value.type !== '404' && (
        <>
          <span className="truncate font-semibold">{value.from}</span>
          <ArrowRightOutlined className="text-text-tertiary" />
        </>
      )}
      <span className="min-w-0 truncate">{value.to}</span>
    </>
  )
}

export default memo(function RedirectCard({ value, editor, features }: RuleProps<Redirect>) {
  const patch = (next: Partial<Redirect>) => editor.patch(value._id, next)
  const notFound = value.type === '404'

  const statusCodeOptions = [
    { label: `301 - ${$gettext('Moved Permanently')}`, value: 301 },
    { label: `302 - ${$gettext('Found')}`, value: 302 },
    { label: `307 - ${$gettext('Temporary Redirect')}`, value: 307 },
    { label: `308 - ${$gettext('Permanent Redirect')}`, value: 308 },
  ]

  return (
    <FormGrid columns={2}>
      <Form.Item label={$gettext('Redirect Type')}>
        <Select value={value.type} options={typeOptions()} onChange={(type) => patch({ type })} />
      </Form.Item>
      {(!notFound || features.redirect404Options) && (
        <Form.Item label={$gettext('Status Code')}>
          <Select
            value={value.status_code}
            options={statusCodeOptions}
            onChange={(status_code) => patch({ status_code })}
          />
        </Form.Item>
      )}
      {!notFound && (
        <Form.Item label={$gettext('Source')}>
          <Input
            value={value.from}
            placeholder={
              value.type === 'url'
                ? $gettext('Source path, e.g., /old')
                : $gettext('Source host, e.g., example.com')
            }
            onChange={(e) => patch({ from: e.target.value })}
          />
        </Form.Item>
      )}
      <Form.Item
        label={$gettext('Target')}
        className={notFound && features.redirect404Options ? 'col-span-full' : undefined}
      >
        <Input
          value={value.to}
          placeholder={
            value.type === 'url'
              ? $gettext('Target path, e.g., /new')
              : $gettext('Target URL, e.g., https://example.com')
          }
          onChange={(e) => patch({ to: e.target.value })}
        />
      </Form.Item>
      {(!notFound || features.redirect404Options) && (
        <Form.Item
          className="mb-0"
          label={$gettext('Keep URI')}
          extra={$gettext('Keep the original request path and query parameters')}
        >
          <Switch checked={value.keep_uri} onChange={(keep_uri) => patch({ keep_uri })} />
        </Form.Item>
      )}
    </FormGrid>
  )
})
