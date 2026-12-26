import { ArrowRightOutlined } from '@ant-design/icons'
import { Collapse, Form, Input, Select, Switch } from 'antd'
import { memo } from 'react'

import CommonEditor from '@/components/common/CommonEditor'
import DurationInput from '@/components/common/DurationInput'
import DynamicTags from '@/components/common/DynamicTags'
import KeyValueEditor from '@/components/common/KeyValueEditor'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'

import ProxyAdvancedFields, { hasAdvancedFields } from './ProxyAdvancedFields'
import ProxyCacheFields, { defaultCache } from './ProxyCacheFields'
import type { ProxyRule, RuleProps } from './setting'

const locationMatchTypes = () => [
  { label: $gettext('Exact Match (=)'), value: '=' },
  { label: $gettext('Priority Prefix Match (^~)'), value: '^~' },
  { label: $gettext('Prefix Match'), value: '' },
  { label: $gettext('Case-sensitive Regex (~)'), value: '~' },
  { label: $gettext('Case-insensitive Regex (~*)'), value: '~*' },
]

const parseLocation = (location: string) => {
  const type = ['=', '^~', '~*', '~'].find((item) => location.startsWith(`${item} `)) ?? ''
  const expression = type ? location.slice(type.length + 1) : location || '/'
  return { type, expression }
}

const buildLocation = (type: string, expression: string) =>
  type ? `${type} ${expression || '/'}` : expression || '/'

const parseHostname = (pass: string) => {
  try {
    return new URL(pass).hostname
  } catch {
    return ''
  }
}

const withCount = (label: string, items: Record<string, string> | null) => {
  const count = Object.keys(items ?? {}).length
  return count ? `${label} (${count})` : label
}

interface Props extends RuleProps<ProxyRule> {
  upstreamNames: string[]
}

export function ProxySummary({ value }: { value: ProxyRule }) {
  return (
    <>
      <span className="shrink-0 truncate font-semibold max-md:max-w-full md:max-w-1/2">
        {value.location}
      </span>
      <ArrowRightOutlined className="text-text-tertiary" />
      <span className="min-w-0 truncate">{value.pass}</span>
    </>
  )
}

export default memo(function ProxyCard({ value, editor, features, upstreamNames }: Props) {
  const patch = (next: Partial<ProxyRule>) => editor.patch(value._id, next)
  const location = parseLocation(value.location)

  const isUpstream = (hostname: string) =>
    hostname !== '' && upstreamNames.some((name) => name.toLowerCase() === hostname)
  const toUpstream = isUpstream(parseHostname(value.pass))
  // 部分服务器转发到上游时不能改写 Host 与请求头
  const requestRewritable = features.upstreamRequestRewrite || !toUpstream
  // 部分服务器的超时与缓冲随上游成员设置
  const tunable = features.upstreamTuning || !toUpstream

  // 与后端 DefaultProxyHost 的规则一致
  const defaultProxyHost = (pass: string) => {
    const hostname = parseHostname(pass)
    const local =
      !hostname.includes('.') ||
      hostname.startsWith('[') ||
      /^\d+(\.\d+){3}$/.test(hostname) ||
      isUpstream(hostname)
    return local ? '$host' : '$proxy_host'
  }

  return (
    <>
      <FormGrid columns={4}>
        {features.matchType && (
          <Form.Item className="md:col-span-2" label={$gettext('Match Type')}>
            <Select
              value={location.type}
              options={locationMatchTypes()}
              onChange={(type) => patch({ location: buildLocation(type, location.expression) })}
            />
          </Form.Item>
        )}
        <Form.Item
          className={features.matchType ? 'md:col-span-2' : 'col-span-full'}
          label={$gettext('Match Expression')}
        >
          <Input
            value={location.expression}
            placeholder={$gettext('e.g., /, /api, ^/api/v[0-9]+/')}
            onChange={(e) => patch({ location: buildLocation(location.type, e.target.value) })}
          />
        </Form.Item>
        <Form.Item
          className="md:col-span-2"
          label={$gettext('Proxy Pass')}
          extra={$gettext('Backend address, e.g., http://127.0.0.1:8080 or http://upstream_name')}
        >
          <Input
            value={value.pass}
            onChange={({ target: { value: pass } }) =>
              patch({ pass, host: defaultProxyHost(pass) })
            }
          />
        </Form.Item>
        {requestRewritable && (
          <Form.Item
            className="md:col-span-2"
            label={$gettext('Proxy Host')}
            extra={$gettext(
              '$host keeps the visitor Host, $proxy_host sends the upstream hostname; empty means $proxy_host',
            )}
          >
            <Input value={value.host} onChange={(e) => patch({ host: e.target.value })} />
          </Form.Item>
        )}
        {features.proxySNI && (
          <Form.Item className="md:col-span-2" label={$gettext('Proxy SNI')}>
            <Input
              value={value.sni}
              placeholder={$gettext('Optional, for HTTPS backends')}
              onChange={(e) => patch({ sni: e.target.value })}
            />
          </Form.Item>
        )}
        {features.resolver && (
          <Form.Item className="md:col-span-2" label={$gettext('DNS Resolver')}>
            <DynamicTags
              value={value.resolver}
              placeholder={$gettext('e.g., 8.8.8.8')}
              onChange={(resolver) => patch({ resolver })}
            />
          </Form.Item>
        )}
        {features.resolver && !!value.resolver?.length && (
          <Form.Item className="md:col-span-2" label={$gettext('Resolver Timeout')}>
            <DurationInput
              value={value.resolver_timeout}
              min={1}
              max={3600}
              onChange={(resolver_timeout) => patch({ resolver_timeout })}
            />
          </Form.Item>
        )}
        {features.proxyCache && (
          <Form.Item label={$gettext('Enable Cache')}>
            <Switch
              checked={!!value.cache}
              onChange={(on) => patch({ cache: on ? defaultCache(features) : null })}
            />
          </Form.Item>
        )}
        {tunable && (
          <Form.Item label={$gettext('Enable Buffering')}>
            <Switch checked={value.buffering} onChange={(buffering) => patch({ buffering })} />
          </Form.Item>
        )}
      </FormGrid>
      <Collapse
        ghost
        className="-mb-4 divide-y divide-border-default border-t border-border-default"
        classNames={{ header: 'px-0', title: 'font-semibold', body: 'px-0 pt-1' }}
        items={[
          !!features.proxyCache &&
            !!value.cache && {
              key: 'cache',
              label: $gettext('Cache Settings'),
              children: (
                <ProxyCacheFields
                  value={value.cache}
                  onChange={(cache) => patch({ cache })}
                  features={features}
                />
              ),
            },
          requestRewritable && {
            key: 'headers',
            label: withCount($gettext('Custom Request Headers'), value.headers),
            children: (
              <KeyValueEditor
                value={value.headers}
                keyPlaceholder={$gettext('Header name')}
                valuePlaceholder={
                  features.proxyHeaderVars
                    ? $gettext('Value or variable like $host, $remote_addr')
                    : $gettext('Header value')
                }
                addButtonText={$gettext('Add Request Header')}
                onChange={(headers) => patch({ headers })}
              />
            ),
          },
          features.proxyReplaces && {
            key: 'replaces',
            label: withCount($gettext('Response Content Replacement'), value.replaces),
            children: (
              <KeyValueEditor
                value={value.replaces}
                keyPlaceholder={$gettext('Original content')}
                valuePlaceholder={$gettext('Replacement content')}
                addButtonText={$gettext('Add Replacement Rule')}
                separator="=>"
                onChange={(replaces) => patch({ replaces })}
              />
            ),
          },
          hasAdvancedFields(features) && {
            key: 'advanced',
            label: $gettext('Advanced Settings'),
            children: (
              <ProxyAdvancedFields
                value={value}
                patch={patch}
                features={features}
                tunable={tunable}
              />
            ),
          },
          {
            key: 'custom',
            label: $gettext('Custom Directives'),
            children: (
              <Form.Item
                className="mb-0"
                extra={$gettext(
                  'Written in the native syntax of the current web server and appended to the end of this rule; not migrated when switching web servers',
                )}
              >
                <CommonEditor
                  value={value.custom}
                  height="20vh"
                  lang={features.lang}
                  onChange={(custom) => patch({ custom })}
                />
              </Form.Item>
            ),
          },
        ].filter((item) => !!item)}
      />
    </>
  )
})
