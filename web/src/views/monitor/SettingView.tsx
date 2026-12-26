import { useQuery } from '@tanstack/react-query'
import { Checkbox, Flex, Form, InputNumber, Switch } from 'antd'

import monitor from '@/api/panel/monitor'
import notify from '@/api/panel/notify'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import FormActions from '@/components/system/FormActions'
import FormSection from '@/components/system/FormSection'
import LoadState from '@/components/system/LoadState'
import { useDraftForm } from '@/hooks/useDraftForm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import ChannelSelect from './ChannelSelect'
import { notifyEvents } from './metrics'

interface Settings {
  monitor: { enabled: boolean; days: number; interval: number; alert_days: number }
  notify: { events: string[]; channels: number[] }
}

const monitorKey = ['monitor', 'setting']
const notifyKey = ['notify', 'setting']

export default function SettingView() {
  const monitoring = useQuery({
    queryKey: monitorKey,
    queryFn: () => muteAlert(() => monitor.setting()),
  })
  const notification = useQuery({
    queryKey: notifyKey,
    queryFn: () => muteAlert(() => notify.setting()),
  })
  if (!monitoring.data || !notification.data) {
    const failed = [monitoring, notification].filter((query) => query.isLoadingError)
    return (
      <LoadState
        error={failed[0]?.error ?? null}
        onRetry={() => Promise.all(failed.map(({ refetch }) => refetch()))}
      />
    )
  }

  return (
    <SettingForm
      saved={{
        monitor: monitoring.data,
        notify: {
          events: notification.data.events ?? [],
          channels: notification.data.channels ?? [],
        },
      }}
    />
  )
}

const required = [{ required: true }]

function SettingForm({ saved }: { saved: Settings }) {
  const { formProps, changed, getValues, sync, reset } = useDraftForm({
    queryKey: ['monitor', 'settings'],
    saved,
  })

  // 两组设置各有接口，只提交改过的
  const handleSave = async () => {
    const values = getValues()
    if (changed.includes('monitor')) await monitor.updateSetting(values.monitor)
    if (changed.includes('notify')) await notify.updateSetting(values.notify)
    queryClient.setQueryData(monitorKey, values.monitor)
    queryClient.setQueryData(notifyKey, values.notify)
    sync(values)
    message.success($gettext('Saved successfully'))
  }

  return (
    <Form {...formProps}>
      <Flex vertical gap="medium">
        <FormSection
          title={$gettext('Monitoring')}
          columns={3}
          extra={
            <Flex align="center" gap="small">
              <ClearButton />
              <Form.Item noStyle name={['monitor', 'enabled']}>
                <Switch aria-label={$gettext('Enable Monitoring')} />
              </Form.Item>
            </Flex>
          }
        >
          <Form.Item
            name={['monitor', 'interval']}
            label={$gettext('Collection Interval')}
            rules={required}
          >
            <InputNumber className="w-full" min={1} max={120} suffix={$gettext('minutes')} />
          </Form.Item>
          <Form.Item name={['monitor', 'days']} label={$gettext('Save Days')} rules={required}>
            <InputNumber className="w-full" min={1} max={365} suffix={$gettext('days')} />
          </Form.Item>
          <Form.Item
            name={['monitor', 'alert_days']}
            label={$gettext('Alert Record Retention')}
            rules={required}
          >
            <InputNumber className="w-full" min={1} max={365} suffix={$gettext('days')} />
          </Form.Item>
        </FormSection>
        <FormSection title={$gettext('System Event Notifications')} columns={1}>
          <Form.Item name={['notify', 'events']} label={$gettext('Events')}>
            <Checkbox.Group
              className="grid w-full items-start gap-x-6 gap-y-3 md:grid-cols-3 2xl:grid-cols-4"
              options={notifyEvents()}
            />
          </Form.Item>
          <Form.Item name={['notify', 'channels']} label={$gettext('Notify Channels')}>
            <ChannelSelect
              placeholder={$gettext('Select channels to receive event notifications')}
            />
          </Form.Item>
        </FormSection>
      </Flex>
      <FormActions dirty={changed.length > 0} onReset={reset} onSave={handleSave} />
    </Form>
  )
}

function ClearButton() {
  const handleClear = async () => {
    await monitor.clear()
    message.success($gettext('Cleared successfully'))
  }

  return (
    <ConfirmDialog
      type="danger"
      countdown={5}
      placement="bottomRight"
      title={$gettext('Clear Monitoring Records')}
      content={$gettext(
        'All collected monitoring data will be permanently deleted. Alert records are not affected.',
      )}
      okText={$gettext('Clear')}
      onConfirm={handleClear}
    >
      <AppButton danger type="text">
        {$gettext('Clear Monitoring Records')}
      </AppButton>
    </ConfirmDialog>
  )
}
