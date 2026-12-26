import {
  Flex,
  Form,
  Input,
  InputNumber,
  Select,
  Switch,
  Tag,
  Typography,
  type SelectProps,
} from 'antd'
import { useState } from 'react'

import SuggestInput from '@/components/common/SuggestInput'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'

import { websiteTypes } from '../websiteTypes'
import BasicAuthSection from './BasicAuthSection'
import Section, { SwitchSection } from './Section'
import type { TabProps } from './setting'

interface AdvancedTabProps extends TabProps {
  /** 标出没填的必填项 */
  showErrors: boolean
  phpOptions: SelectProps['options']
  onSwitchType: (target: { type: string; php: number; proxy: string }) => unknown
  onReset: () => unknown
}

export default function AdvancedTab({
  showErrors,
  phpOptions,
  onSwitchType,
  onReset,
  ...fields
}: AdvancedTabProps) {
  const { setting, patch, features } = fields

  return (
    <div className="divide-y divide-border-default">
      {features.stat && (
        <SwitchSection
          title={$gettext('Access Statistics')}
          checked={setting.stat_enabled}
          onChange={(stat_enabled) => patch({ stat_enabled })}
        />
      )}
      {features.lsCache && (
        <SwitchSection
          title="LSCache"
          description={$gettext(
            'Enables the LiteSpeed cache module for this site. Pages are cached only when the application asks for it, e.g. WordPress with the LiteSpeed Cache plugin.',
          )}
          checked={setting.lscache}
          onChange={(lscache) => patch({ lscache })}
        />
      )}
      <LogSection {...fields} />
      {features.rateLimit && <RateLimitSection {...fields} />}
      {features.realIP && <RealIPSection {...fields} />}
      <BasicAuthSection {...fields} showErrors={showErrors} />
      {/* 切换成功后清空所选目标 */}
      <TypeSection
        key={setting.type}
        type={setting.type}
        phpOptions={phpOptions}
        onSwitchType={onSwitchType}
      />
      <Section
        title={$gettext('Reset Configuration')}
        description={$gettext(
          'Domains, ports, directories, PHP version and the proxy target are kept. Other settings, including HTTPS and custom configs, are restored to defaults.',
        )}
        extra={
          <ConfirmDialog
            type="danger"
            countdown={5}
            placement="topRight"
            content={$gettext('Are you sure you want to reset the configuration?')}
            okText={$gettext('Reset')}
            onConfirm={onReset}
          >
            <AppButton danger>{$gettext('Reset')}</AppButton>
          </ConfirmDialog>
        }
      />
    </div>
  )
}

type TypeSectionProps = Pick<AdvancedTabProps, 'phpOptions' | 'onSwitchType'> & { type: string }

function TypeSection({ type, phpOptions, onSwitchType }: TypeSectionProps) {
  const [target, setTarget] = useState<string>()
  const [php, setPHP] = useState<number>()
  const [proxy, setProxy] = useState('')

  const options = websiteTypes()
  const labelOf = (value?: string) =>
    options.find((item) => item.value === value)?.label ?? value ?? ''

  const ready =
    target === 'static' || (target === 'php' && !!php) || (target === 'proxy' && !!proxy.trim())

  const handleSwitch = () =>
    onSwitchType({
      type: target!,
      php: target === 'php' ? php! : 0,
      proxy: target === 'proxy' ? proxy.trim() : '',
    })

  return (
    <Section
      title={$gettext('Website Type')}
      description={$gettext(
        'After switching, common settings and website files will be preserved. The original type-specific configuration will be deleted and rebuilt for the new type.',
      )}
      extra={<Tag className="me-0">{labelOf(type)}</Tag>}
    >
      <FormGrid columns={3} flush className="items-end">
        <Form.Item label={$gettext('Target Website Type')}>
          <Select
            value={target}
            options={options.map((item) => ({ ...item, disabled: item.value === type }))}
            placeholder={$gettext('Select Website Type')}
            onChange={setTarget}
          />
        </Form.Item>
        {target === 'php' && (
          <Form.Item label={$gettext('PHP Version')}>
            <Select
              value={php}
              options={phpOptions}
              placeholder={$gettext('Select PHP Version')}
              onChange={setPHP}
            />
          </Form.Item>
        )}
        {target === 'proxy' && (
          <Form.Item label={$gettext('Proxy Target')}>
            <Input
              value={proxy}
              placeholder={$gettext('For example: http://127.0.0.1:3000')}
              onChange={(e) => setProxy(e.target.value)}
            />
          </Form.Item>
        )}
        <Form.Item>
          <ConfirmDialog
            type="danger"
            title={$gettext('Confirm Website Type Switch')}
            content={$gettext(
              'Switch the website type from %{ from } to %{ to }? Common settings and website files will be preserved. The original type-specific configuration will be deleted and rebuilt for the new type.',
              { from: labelOf(type), to: labelOf(target) },
            )}
            okText={$gettext('Confirm Switch')}
            onConfirm={handleSwitch}
          >
            <AppButton danger disabled={!ready}>
              {$gettext('Switch Website Type')}
            </AppButton>
          </ConfirmDialog>
        </Form.Item>
      </FormGrid>
    </Section>
  )
}

interface PresetInputProps {
  value: string
  /** 清空后失焦时恢复的值 */
  fallback: string
  options: { label: string; value: string }[]
  onChange: (value: string) => void
}

/** 可从预设中选，也可直接填写 */
function PresetInput({ value, fallback, options, onChange }: PresetInputProps) {
  return (
    <SuggestInput
      value={value}
      placeholder={fallback}
      options={options}
      optionRender={({ label, value: preset }) =>
        label === preset ? (
          label
        ) : (
          <Flex justify="space-between" gap="medium">
            {label}
            <Typography.Text ellipsis type="secondary">
              {preset}
            </Typography.Text>
          </Flex>
        )
      }
      onChange={onChange}
      onBlur={() => value || onChange(fallback)}
    />
  )
}

function LogSection({ setting, patch, features }: TabProps) {
  const accessLog = `/opt/ace/sites/${setting.name}/log/access.log`
  const errorLog = `/opt/ace/sites/${setting.name}/log/error.log`
  const optionsOf = (path: string) => [
    { label: $gettext('Disabled'), value: 'off' },
    { label: $gettext('Default Path'), value: path },
  ]

  return (
    <Section title={$gettext('Log Settings')}>
      <FormGrid columns={2} flush>
        <Form.Item label={$gettext('Access Log')}>
          <PresetInput
            value={setting.access_log}
            fallback={accessLog}
            options={optionsOf(accessLog)}
            onChange={(access_log) => patch({ access_log })}
          />
        </Form.Item>
        {features.errorLog && (
          <Form.Item label={$gettext('Error Log')}>
            <PresetInput
              value={setting.error_log}
              fallback={errorLog}
              options={optionsOf(errorLog)}
              onChange={(error_log) => patch({ error_log })}
            />
          </Form.Item>
        )}
      </FormGrid>
    </Section>
  )
}

function RateLimitSection({ setting, patch, features }: TabProps) {
  const limit = setting.rate_limit
  const patchLimit = (next: Partial<NonNullable<typeof limit>>) =>
    patch({ rate_limit: { ...limit!, ...next } })

  return (
    <SwitchSection
      title={$gettext('Rate Limiting')}
      checked={!!limit}
      onChange={(on) => patch({ rate_limit: on ? { per_server: 0, per_ip: 0, rate: 0 } : null })}
    >
      {limit && (
        <FormGrid columns={3} flush>
          {features.rateLimitConn && (
            <>
              <Form.Item
                label={$gettext('Concurrent Limit')}
                extra={$gettext('Limit the maximum concurrent connections for this site')}
              >
                <InputNumber
                  className="w-full"
                  value={limit.per_server || null}
                  min={0}
                  max={100000}
                  placeholder={$gettext('Unlimited')}
                  onChange={(value) => patchLimit({ per_server: value ?? 0 })}
                />
              </Form.Item>
              <Form.Item
                label={$gettext('Per IP Limit')}
                extra={$gettext('Limit the maximum concurrent connections per IP')}
              >
                <InputNumber
                  className="w-full"
                  value={limit.per_ip || null}
                  min={0}
                  max={10000}
                  placeholder={$gettext('Unlimited')}
                  onChange={(value) => patchLimit({ per_ip: value ?? 0 })}
                />
              </Form.Item>
            </>
          )}
          <Form.Item
            label={$gettext('Rate Limit')}
            extra={$gettext('Limit the rate of each request (unit: KB)')}
          >
            <InputNumber
              className="w-full"
              value={limit.rate || null}
              min={0}
              max={1000000}
              placeholder={$gettext('Unlimited')}
              onChange={(value) => patchLimit({ rate: value ?? 0 })}
            />
          </Form.Item>
        </FormGrid>
      )}
    </SwitchSection>
  )
}

const realIPHeaders = toOptions([
  'X-Real-IP',
  'X-Forwarded-For',
  'CF-Connecting-IP',
  'True-Client-IP',
  'Ali-Cdn-Real-Ip',
  'EO-Connecting-IP',
])

function RealIPSection({ setting, patch, features }: TabProps) {
  const realIP = setting.real_ip
  const patchRealIP = (next: Partial<NonNullable<typeof realIP>>) =>
    patch({ real_ip: { ...realIP!, ...next } })

  return (
    <SwitchSection
      title={$gettext('Real IP')}
      description={$gettext(
        'Configure trusted proxy IPs (e.g., CDN or Frp) to identify real visitor IPs.',
      )}
      checked={!!realIP}
      onChange={(on) =>
        patch({ real_ip: on ? { from: [], header: 'X-Real-IP', recursive: false } : null })
      }
    >
      {realIP && (
        <FormGrid columns={2} flush>
          <Form.Item
            className="col-span-full"
            label={$gettext('IP Sources')}
            extra={$gettext(
              'If using Frp, fill in the Frp IP address (e.g., 127.0.0.1). If using CDN, fill in the CDN IP ranges. If unsure, you can fill in 0.0.0.0/0 (ipv4) or ::/0 (ipv6) [insecure].',
            )}
          >
            <Input.TextArea
              // 空行与空白在保存时清理
              value={realIP.from?.join('\n')}
              placeholder={$gettext('One per line, e.g., 127.0.0.1 or 10.0.0.0/8')}
              autoSize={{ minRows: 3, maxRows: 10 }}
              onChange={(e) => patchRealIP({ from: e.target.value.split('\n') })}
            />
          </Form.Item>
          <Form.Item label={$gettext('IP Header')}>
            <PresetInput
              value={realIP.header}
              fallback="X-Real-IP"
              options={realIPHeaders}
              onChange={(header) => patchRealIP({ header })}
            />
          </Form.Item>
          {features.realIPRecursive && (
            <Form.Item
              label={$gettext('Recursive')}
              extra={$gettext('Recursively search for real IP in X-Forwarded-For header')}
            >
              <Switch
                checked={realIP.recursive}
                onChange={(recursive) => patchRealIP({ recursive })}
              />
            </Form.Item>
          )}
        </FormGrid>
      )}
    </SwitchSection>
  )
}
