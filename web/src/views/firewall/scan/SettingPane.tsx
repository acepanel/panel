import { useQuery } from '@tanstack/react-query'
import { Alert, Flex, Form, InputNumber, Select, Switch, Typography } from 'antd'

import firewall from '@/api/panel/firewall'
import ListInput from '@/components/common/ListInput'
import AppButton from '@/components/system/AppButton'
import FormActions from '@/components/system/FormActions'
import FormSection from '@/components/system/FormSection'
import LoadError from '@/components/system/LoadError'
import LoadState from '@/components/system/LoadState'
import { useDraftForm } from '@/hooks/useDraftForm'
import { confirmAction } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import { filledAddresses } from '../shared'

interface Setting {
  enabled: boolean
  days: number
  interfaces: string[]
  auto_block: boolean
  block_threshold: number
  block_window: number
  block_duration: number
  block_outbound: boolean
  whitelist: string[]
}

const settingKey = ['firewall', 'scanSetting']

const toModel = (saved: any): Setting => ({
  enabled: saved.enabled,
  days: saved.days || 30,
  interfaces: saved.interfaces ?? [],
  auto_block: saved.auto_block,
  block_threshold: saved.block_threshold || 100,
  block_window: saved.block_window || 5,
  block_duration: saved.block_duration,
  block_outbound: saved.block_outbound,
  whitelist: saved.whitelist ?? [],
})

const useSetting = () =>
  useQuery({
    queryKey: settingKey,
    queryFn: () => muteAlert(() => firewall.scanSetting()),
    select: toModel,
  })

const saveSetting = async (setting: Setting) => {
  await firewall.updateScanSetting(setting)
  queryClient.setQueryData(settingKey, setting)
  message.success($gettext('Saved successfully'))
}

/** 未启用时的说明，已有的记录仍可查看 */
export function DisabledAlert() {
  const { data } = useSetting()
  if (!data || data.enabled) return null

  return (
    <Alert
      showIcon
      type="warning"
      className="mb-4"
      title={
        <Flex wrap className="gap-x-6 gap-y-1">
          {$gettext('Scan Awareness Disabled')}
          <Typography.Text type="secondary">
            {$gettext(
              'Not recommended for servers exposed to the public internet, as it generates a large number of scan records and may cause performance issues',
            )}
          </Typography.Text>
        </Flex>
      }
      action={
        <AppButton size="small" onClick={() => saveSetting({ ...data, enabled: true })}>
          {$gettext('Enable')}
        </AppButton>
      }
    />
  )
}

export default function SettingPane() {
  const { data, error, refetch } = useSetting()
  if (!data) return <LoadState error={error} onRetry={refetch} />
  return <SettingForm saved={data} />
}

function SettingForm({ saved }: { saved: Setting }) {
  const { formProps, changed, getPayload, sync, reset } = useDraftForm({
    queryKey: settingKey,
    saved,
    encode: (values: Setting) => ({ ...values, whitelist: filledAddresses(values.whitelist) }),
  })
  const { form } = formProps

  const save = async () => {
    const next = getPayload()
    await saveSetting(next)
    sync(next)
  }

  const handleSave = async () => {
    if (!saved.enabled || form.getFieldValue('enabled')) return save()
    const ok = await confirmAction({
      title: $gettext('Disable Scan Awareness'),
      content: $gettext(
        'All IPs blocked by scan awareness will be unblocked immediately after it is disabled. Continue?',
      ),
      onConfirm: save,
    })
    if (ok) return
    form.setFieldValue('enabled', true)
    sync()
  }

  return (
    <Form {...formProps}>
      <Flex vertical gap="medium">
        <FormSection>
          <Form.Item
            name="enabled"
            label={$gettext('Scan Awareness')}
            extra={
              <span className="text-warning">
                {$gettext(
                  'Not recommended for servers exposed to the public internet, as it generates a large number of scan records and may cause performance issues',
                )}
              </span>
            }
          >
            <Switch />
          </Form.Item>
          <RecordFields />
        </FormSection>
        <AutoBlockSection />
      </Flex>
      <FormActions dirty={changed.length > 0} onReset={reset} onSave={handleSave} />
    </Form>
  )
}

function RecordFields() {
  const enabled = Form.useWatch('enabled')
  const {
    data: interfaces,
    error,
    refetch,
  } = useQuery({
    queryKey: ['firewall', 'scanInterfaces'],
    queryFn: () => muteAlert(() => firewall.scanInterfaces()),
  })
  if (!enabled) return null

  return (
    <>
      <Form.Item name="days" label={$gettext('Retention Days')} rules={[{ required: true }]}>
        <InputNumber className="w-full" min={1} max={365} />
      </Form.Item>
      <Form.Item name="interfaces" label={$gettext('Network Interfaces')}>
        <Select
          mode="multiple"
          allowClear
          showSearch={{ optionFilterProp: 'label' }}
          placeholder={$gettext('Auto detect')}
          notFoundContent={error ? <LoadError error={error} onRetry={refetch} /> : undefined}
          options={interfaces?.map(({ name, ips, status }: any) => ({
            label: `${name} (${ips?.join(', ') || status})`,
            value: name,
          }))}
        />
      </Form.Item>
    </>
  )
}

function AutoBlockSection() {
  const enabled = Form.useWatch('enabled')
  const autoBlock = Form.useWatch('auto_block')
  if (!enabled) return null

  return (
    <FormSection>
      <Form.Item
        name="auto_block"
        label={$gettext('Auto Block')}
        extra={$gettext(
          'Scan awareness runs before the system firewall, so it is normal for blocked IPs to continue generating scan records.',
        )}
      >
        <Switch />
      </Form.Item>
      {autoBlock && (
        <>
          <Form.Item
            name="block_threshold"
            label={$gettext('Block Threshold')}
            rules={[{ required: true }]}
          >
            <InputNumber className="w-full" min={1} max={100000} />
          </Form.Item>
          <Form.Item
            name="block_window"
            label={$gettext('Time Window (minutes)')}
            rules={[{ required: true }]}
          >
            <InputNumber className="w-full" min={1} max={1440} />
          </Form.Item>
          <Form.Item
            name="block_duration"
            label={$gettext('Block Duration (hours)')}
            rules={[{ required: true }]}
          >
            <InputNumber className="w-full" min={0} max={87600} suffix={<PermanentHint />} />
          </Form.Item>
          <Form.Item
            name="block_outbound"
            label={$gettext('Block Outbound')}
            extra={$gettext('Also drop traffic from this server to blocked IPs')}
          >
            <Switch />
          </Form.Item>
          <Form.Item name="whitelist" label={$gettext('IP Whitelist')}>
            <ListInput placeholder="10.0.0.0/8" />
          </Form.Item>
        </>
      )}
    </FormSection>
  )
}

function PermanentHint() {
  const duration = Form.useWatch('block_duration')
  if (duration !== 0) return null
  return <Typography.Text type="secondary">{$gettext('Permanent')}</Typography.Text>
}
