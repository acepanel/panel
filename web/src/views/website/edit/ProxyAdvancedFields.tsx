import { Form, Input, InputNumber, Select, Space, Switch } from 'antd'
import { useState } from 'react'

import DurationInput from '@/components/common/DurationInput'
import DynamicTags from '@/components/common/DynamicTags'
import KeyValueEditor from '@/components/common/KeyValueEditor'
import FormGrid from '@/components/system/FormGrid'
import { SECOND } from '@/utils/common'
import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'
import type { WebServerFeatures } from '@/utils/webserver'

import { SwitchSection } from './Section'
import type { ProxyRule } from './setting'

const MINUTE = 60 * SECOND

// 字段数随服务器增减，平分一行
const fieldRow = '-mb-6 grid gap-x-6 md:auto-cols-fr md:grid-flow-col'

/** 当前服务器不支持的项取零值 */
const blockDefaults = (features: WebServerFeatures) => {
  const timeout = (key: string) => (features.proxyTimeouts.includes(key) ? MINUTE : 0)
  return {
    timeout: { connect: timeout('connect'), read: timeout('read'), send: timeout('send') },
    retry: {
      conditions: features.proxyRetry.includes('conditions') ? ['error', 'timeout'] : [],
      tries: 0,
      timeout: 0,
    },
    ssl_backend: {
      verify: false,
      trusted_certificate: '',
      verify_depth: features.proxySSLVerifyDepth ? 1 : 0,
    },
    response_headers: { hide: [], add: {} },
    access_control: { allow: [], deny: [] },
  } satisfies Partial<ProxyRule>
}

type Block = keyof ReturnType<typeof blockDefaults>

export const hasAdvancedFields = (features: WebServerFeatures) =>
  features.proxyHTTPVersions.length > 0 ||
  features.proxyBodySize ||
  features.proxyTimeouts.length > 0 ||
  features.proxyRetry.length > 0 ||
  features.proxySSLVerify ||
  features.proxyResponseHeaders ||
  features.proxyAccessControl

interface Props {
  value: ProxyRule
  patch: (next: Partial<ProxyRule>) => void
  features: WebServerFeatures
  /** 能否按规则设置超时 */
  tunable: boolean
}

export default function ProxyAdvancedFields({ value, patch, features, tunable }: Props) {
  const { timeout, retry, ssl_backend, response_headers, access_control } = value

  const toggle = (block: Block) => ({
    checked: !!value[block],
    onChange: (on: boolean) => patch({ [block]: on ? blockDefaults(features)[block] : null }),
  })
  const patchBlock = <K extends Block>(block: K, next: Partial<NonNullable<ProxyRule[K]>>) =>
    patch({ [block]: { ...value[block], ...next } })

  return (
    <div className="divide-y divide-border-default">
      {(features.proxyHTTPVersions.length > 0 || features.proxyBodySize) && (
        <FormGrid columns={2}>
          {features.proxyHTTPVersions.length > 0 && (
            <Form.Item label={$gettext('HTTP Version')}>
              <Select
                value={value.http_version || undefined}
                options={features.proxyHTTPVersions.map((version) => ({
                  label: `HTTP/${version}`,
                  value: version,
                }))}
                placeholder={$gettext('Select HTTP version')}
                onChange={(http_version) => patch({ http_version })}
              />
            </Form.Item>
          )}
          {features.proxyBodySize && (
            <Form.Item label={$gettext('Max Body Size')}>
              <SizeInput
                value={value.client_max_body_size}
                onChange={(client_max_body_size) => patch({ client_max_body_size })}
              />
            </Form.Item>
          )}
        </FormGrid>
      )}
      {tunable && features.proxyTimeouts.length > 0 && (
        <SwitchSection title={$gettext('Timeout Settings')} {...toggle('timeout')}>
          {timeout && (
            <div className={fieldRow}>
              {features.proxyTimeouts.includes('connect') && (
                <Form.Item label={$gettext('Connect Timeout')}>
                  <DurationInput
                    value={timeout.connect}
                    min={1}
                    onChange={(connect) => patchBlock('timeout', { connect })}
                  />
                </Form.Item>
              )}
              {features.proxyTimeouts.includes('read') && (
                <Form.Item label={$gettext('Read Timeout')}>
                  <DurationInput
                    value={timeout.read}
                    min={1}
                    onChange={(read) => patchBlock('timeout', { read })}
                  />
                </Form.Item>
              )}
              {features.proxyTimeouts.includes('send') && (
                <Form.Item label={$gettext('Send Timeout')}>
                  <DurationInput
                    value={timeout.send}
                    min={1}
                    onChange={(send) => patchBlock('timeout', { send })}
                  />
                </Form.Item>
              )}
            </div>
          )}
        </SwitchSection>
      )}
      {features.proxyRetry.length > 0 && (
        <SwitchSection title={$gettext('Retry Settings')} {...toggle('retry')}>
          {retry && (
            <div className={fieldRow}>
              {features.proxyRetry.includes('conditions') && (
                <Form.Item label={$gettext('Retry Conditions')}>
                  <Select
                    mode="multiple"
                    value={retry.conditions}
                    options={toOptions([
                      'error',
                      'timeout',
                      'invalid_header',
                      'http_500',
                      'http_502',
                      'http_503',
                      'http_504',
                      'http_429',
                      'non_idempotent',
                      'off',
                    ])}
                    placeholder={$gettext('Select retry conditions')}
                    onChange={(conditions) => patchBlock('retry', { conditions })}
                  />
                </Form.Item>
              )}
              {features.proxyRetry.includes('tries') && (
                <Form.Item label={$gettext('Max Tries')}>
                  <InputNumber
                    className="w-full"
                    value={retry.tries || null}
                    min={0}
                    placeholder={$gettext('Unlimited')}
                    onChange={(tries) => patchBlock('retry', { tries: tries ?? 0 })}
                  />
                </Form.Item>
              )}
              {features.proxyRetry.includes('timeout') && (
                <Form.Item label={$gettext('Retry Timeout')}>
                  <DurationInput
                    value={retry.timeout}
                    min={0}
                    placeholder={$gettext('Unlimited')}
                    onChange={(duration) => patchBlock('retry', { timeout: duration })}
                  />
                </Form.Item>
              )}
            </div>
          )}
        </SwitchSection>
      )}
      {features.proxySSLVerify && value.pass.startsWith('https') && (
        <SwitchSection title={$gettext('SSL Backend Verify')} {...toggle('ssl_backend')}>
          {ssl_backend && (
            <FormGrid columns={4} flush>
              <Form.Item label={$gettext('Enable Verify')}>
                <Switch
                  checked={ssl_backend.verify}
                  onChange={(verify) => patchBlock('ssl_backend', { verify })}
                />
              </Form.Item>
              {features.proxySSLVerifyDepth && (
                <Form.Item label={$gettext('Verify Depth')}>
                  <InputNumber
                    className="w-full"
                    value={ssl_backend.verify_depth || null}
                    min={1}
                    max={10}
                    onChange={(depth) => patchBlock('ssl_backend', { verify_depth: depth ?? 0 })}
                  />
                </Form.Item>
              )}
              <Form.Item
                className={features.proxySSLVerifyDepth ? 'md:col-span-2' : 'md:col-span-3'}
                label={$gettext('Trusted Certificate')}
              >
                <Input
                  value={ssl_backend.trusted_certificate}
                  placeholder={$gettext(
                    'CA certificate path, e.g. /etc/ssl/certs/ca-certificates.crt',
                  )}
                  onChange={(e) =>
                    patchBlock('ssl_backend', { trusted_certificate: e.target.value })
                  }
                />
              </Form.Item>
            </FormGrid>
          )}
        </SwitchSection>
      )}
      {features.proxyResponseHeaders && (
        <SwitchSection title={$gettext('Response Headers')} {...toggle('response_headers')}>
          {response_headers && (
            <FormGrid columns={2} flush>
              <Form.Item label={$gettext('Hide Headers')}>
                <Select
                  mode="tags"
                  value={response_headers.hide}
                  options={toOptions([
                    'X-Powered-By',
                    'Server',
                    'X-AspNet-Version',
                    'X-AspNetMvc-Version',
                    'X-Runtime',
                    'X-Version',
                  ])}
                  placeholder={$gettext('Select or input headers to hide')}
                  onChange={(hide) => patchBlock('response_headers', { hide })}
                />
              </Form.Item>
              <Form.Item
                label={$gettext('Add Headers')}
                extra={$gettext(
                  'Custom headers replace the site-level HSTS and Alt-Svc headers for this location',
                )}
              >
                <KeyValueEditor
                  value={response_headers.add}
                  keyPlaceholder={$gettext('Header name')}
                  valuePlaceholder={$gettext('Header value')}
                  addButtonText={$gettext('Add Response Header')}
                  onChange={(add) => patchBlock('response_headers', { add })}
                />
              </Form.Item>
            </FormGrid>
          )}
        </SwitchSection>
      )}
      {features.proxyAccessControl && (
        <SwitchSection title={$gettext('IP Access Control')} {...toggle('access_control')}>
          {access_control && (
            <FormGrid columns={2} flush>
              <Form.Item label={$gettext('Allow IPs')}>
                <DynamicTags
                  value={access_control.allow}
                  placeholder={$gettext('IP or CIDR, e.g. 192.168.1.0/24')}
                  onChange={(allow) => patchBlock('access_control', { allow })}
                />
              </Form.Item>
              <Form.Item label={$gettext('Deny IPs')}>
                <DynamicTags
                  value={access_control.deny}
                  placeholder={$gettext('IP or CIDR, e.g. all')}
                  onChange={(deny) => patchBlock('access_control', { deny })}
                />
              </Form.Item>
            </FormGrid>
          )}
        </SwitchSection>
      )}
    </div>
  )
}

const sizeFactors = { g: 1024 ** 3, m: 1024 ** 2, k: 1024 }

type SizeUnit = keyof typeof sizeFactors

const sizeUnits: SizeUnit[] = ['g', 'm', 'k']

/** 以字节为准，单位只影响显示 */
function SizeInput({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const [unit, setUnit] = useState<SizeUnit>(
    () => (value > 0 && sizeUnits.find((item) => value % sizeFactors[item] === 0)) || 'm',
  )

  return (
    <Space.Compact block>
      <InputNumber
        className="flex-1"
        value={value ? Number((value / sizeFactors[unit]).toFixed(4)) : null}
        min={0}
        placeholder={$gettext('Use global')}
        onChange={(size) => onChange(size ? Math.round(size * sizeFactors[unit]) : 0)}
      />
      <Select
        className="w-25"
        value={unit}
        options={[
          { label: 'KB', value: 'k' },
          { label: 'MB', value: 'm' },
          { label: 'GB', value: 'g' },
        ]}
        onChange={setUnit}
      />
    </Space.Compact>
  )
}
