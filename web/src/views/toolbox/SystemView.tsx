import { useQuery } from '@tanstack/react-query'
import { useInterval } from 'ahooks'
import { Alert, Button, Flex, Form, Input, InputNumber, Select, Skeleton } from 'antd'
import dayjs from 'dayjs'
import timezonePlugin from 'dayjs/plugin/timezone'
import utcPlugin from 'dayjs/plugin/utc'
import { useState } from 'react'

import home from '@/api/panel/home'
import system from '@/api/panel/toolbox-system'
import CommonEditor from '@/components/common/CommonEditor'
import DateTimePicker from '@/components/common/DateTimePicker'
import ListInput from '@/components/common/ListInput'
import AppButton from '@/components/system/AppButton'
import AppModal from '@/components/system/AppModal'
import FormSection from '@/components/system/FormSection'
import GroupForm from '@/components/system/GroupForm'
import LoadError from '@/components/system/LoadError'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import SaveField from '@/components/system/SaveField'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import { requiredList } from '@/utils/rules'

dayjs.extend(utcPlugin)
dayjs.extend(timezonePlugin)

interface TimeModel {
  timezone: string
  /** 留空表示不改时间 */
  time: number | null
}

const hostnameKey = ['toolbox-system', 'hostname']
const hostsKey = ['toolbox-system', 'hosts']
const swapKey = ['toolbox-system', 'swap']
const timezoneKey = ['toolbox-system', 'timezone']
const clockKey = ['toolbox-system', 'clock']

export default function SystemView() {
  return (
    <Flex vertical gap="medium">
      <FormSection title={$gettext('Basic Settings')}>
        <HostnameField />
        <SwapField />
      </FormSection>
      <TimeSection />
      <HostsSection />
    </Flex>
  )
}

/** 单个字段未就绪时的占位 */
function FieldState({ error, onRetry }: { error: Error | null; onRetry: () => unknown }) {
  return (
    <div className="mb-6">
      {error ? (
        <LoadError error={error} onRetry={onRetry} />
      ) : (
        <Skeleton active title={false} paragraph={{ rows: 2 }} />
      )}
    </div>
  )
}

function HostnameField() {
  const { data, error, refetch } = useQuery({
    queryKey: hostnameKey,
    queryFn: () => muteAlert(() => system.hostname()),
  })
  if (data === undefined) return <FieldState error={error} onRetry={refetch} />

  const handleSave = async (hostname: string) => {
    await system.updateHostname(hostname)
    queryClient.setQueryData(hostnameKey, hostname)
    message.success($gettext('Saved successfully'))
  }

  return (
    <SaveField
      label={$gettext('System Hostname')}
      rules={[{ required: true }]}
      saved={data}
      onSave={handleSave}
    >
      <Input placeholder={$gettext('Enter hostname, e.g. myserver')} />
    </SaveField>
  )
}

function SwapField() {
  const { data, error, refetch } = useQuery({
    queryKey: swapKey,
    queryFn: () => muteAlert(() => system.swap()),
  })
  if (!data) return <FieldState error={error} onRetry={refetch} />

  const handleSave = async (size: number) => {
    // 失败时原有的 SWAP 可能已被移除
    await system
      .updateSwap(size)
      .finally(() => void queryClient.invalidateQueries({ queryKey: swapKey }))
    message.success($gettext('Saved successfully'))
  }

  return (
    <SaveField
      label={$gettext('Panel SWAP Size')}
      extra={$gettext('System total %{ total }, used %{ used }, free %{ free }', {
        total: data.total,
        used: data.used,
        free: data.free,
      })}
      rules={[{ required: true }]}
      saved={data.size}
      onSave={handleSave}
    >
      <InputNumber className="w-full" min={0} suffix="MB" />
    </SaveField>
  )
}

function TimeSection() {
  const { data, error, refetch } = useQuery({
    queryKey: timezoneKey,
    queryFn: () => muteAlert(() => system.timezone()),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />
  // 系统没有设置时区时为 n/a，实际按 UTC
  const timezone = data.timezone === 'n/a' ? 'UTC' : data.timezone
  return <TimeForm timezone={timezone} timezones={data.timezones} />
}

interface TimeFormProps {
  timezone: string
  timezones: { label: string; value: string }[]
}

function TimeForm({ timezone: current, timezones }: TimeFormProps) {
  const [form] = Form.useForm<TimeModel>()
  const values = Form.useWatch([], form)
  const dirty = !!values && (values.timezone !== current || values.time !== null)

  const handleSave = async () => {
    const { timezone, time }: TimeModel = form.getFieldsValue(true)
    if (timezone !== current) await system.updateTimezone(timezone)
    if (time !== null) {
      // 所选时间按所选时区理解
      const picked = dayjs.tz(dayjs(time).format('YYYY-MM-DDTHH:mm:ss'), timezone)
      await system.updateTime(picked.format())
      form.setFieldValue('time', null)
    }
    void queryClient.invalidateQueries({ queryKey: timezoneKey })
    void queryClient.invalidateQueries({ queryKey: clockKey })
    message.success($gettext('Saved successfully'))
  }

  return (
    <FormSection
      title={$gettext('Time')}
      extra={<Clock timezone={current} />}
      actions={
        <AppButton type="primary" disabled={!dirty} onClick={handleSave}>
          {$gettext('Save')}
        </AppButton>
      }
    >
      {/* 不输出 form 元素，两项与右侧单独提交的同步排在同一栅格里 */}
      <Form
        form={form}
        component={false}
        layout="vertical"
        initialValues={{ timezone: current, time: null }}
      >
        <Form.Item name="timezone" label={$gettext('Select Timezone')}>
          <Select
            showSearch={{ optionFilterProp: 'label' }}
            placeholder={$gettext('Please select a timezone')}
            options={timezones}
          />
        </Form.Item>
        <Form.Item
          name="time"
          label={$gettext('Modify Time')}
          extra={$gettext(
            'After manually changing the time, it may still be overwritten by system automatic time synchronization.',
          )}
        >
          <DateTimePicker className="w-full" />
        </Form.Item>
      </Form>
      <SyncField />
    </FormSection>
  )
}

/** 服务器的当前时间，按读取时刻与本机的差值走时 */
function Clock({ timezone }: { timezone: string }) {
  const [now, setNow] = useState(() => Date.now())
  const { data, dataUpdatedAt } = useQuery({
    queryKey: clockKey,
    queryFn: () => muteAlert(() => home.current([], [])),
  })
  useInterval(() => setNow(Date.now()), 1000)

  const time = data && dayjs(data.time).valueOf() + Math.max(0, now - dataUpdatedAt)
  return (
    <Flex gap="small" className="tabular-nums">
      {time ? dayjs(time).tz(timezone).format('YYYY-MM-DD HH:mm:ss') : '-'}
      <span className="text-text-secondary">{timezone}</span>
    </Flex>
  )
}

function SyncField() {
  const [form] = Form.useForm<{ server: string }>()
  const [ntpOpen, setNtpOpen] = useState(false)

  const handleSync = async () => {
    await system.syncTime(form.getFieldsValue(true).server || undefined)
    void queryClient.invalidateQueries({ queryKey: clockKey })
    message.success($gettext('Synchronized successfully'))
  }

  return (
    <>
      <Form form={form} layout="vertical" initialValues={{ server: '' }}>
        <Form.Item
          label={$gettext('NTP Server')}
          htmlFor="server"
          extra={
            <Flex wrap className="gap-x-2">
              {$gettext('Optional, leave empty to use default servers')}
              <a onClick={() => setNtpOpen(true)}>{$gettext('Configure Default Servers')}</a>
            </Flex>
          }
        >
          <Flex gap="small">
            <Form.Item name="server" noStyle>
              <Input />
            </Form.Item>
            <AppButton htmlType="submit" onClick={handleSync}>
              {$gettext('Synchronize Time')}
            </AppButton>
          </Flex>
        </Form.Item>
      </Form>
      <AppModal
        open={ntpOpen}
        onOpenChange={setNtpOpen}
        size="sm"
        title={$gettext('System NTP Server Configuration')}
      >
        <NtpContent onClose={() => setNtpOpen(false)} />
      </AppModal>
    </>
  )
}

function HostsSection() {
  const { data, error, refetch } = useQuery({
    queryKey: hostsKey,
    queryFn: () => muteAlert(() => system.hosts()),
  })
  if (data === undefined) return <LoadState error={error} onRetry={refetch} />
  return <HostsForm saved={data} />
}

function HostsForm({ saved }: { saved: string }) {
  const handleSave = async ({ hosts }: { hosts: string }) => {
    await system.updateHosts(hosts)
    queryClient.setQueryData(hostsKey, hosts)
    message.success($gettext('Saved successfully'))
  }

  return (
    <GroupForm title={$gettext('Hosts')} saved={{ hosts: saved }} onSave={handleSave}>
      <Form.Item name="hosts" className="col-span-full">
        <CommonEditor height="18rem" />
      </Form.Item>
    </GroupForm>
  )
}

function NtpContent({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm<{ servers: string[] }>()
  const { data, error, refetch } = useQuery({
    queryKey: ['toolbox-system', 'ntpServers'],
    queryFn: () => muteAlert(() => system.ntpServers()),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />

  const detected = data.service_type !== 'unknown'

  const handleSave = async () => {
    const values: { servers: string[] } = form.getFieldsValue(true)
    await system.updateNtpServers(values.servers.filter(Boolean))
    message.success($gettext('Saved successfully'))
    onClose()
  }

  return (
    <>
      {!detected && (
        <Alert
          showIcon
          type="warning"
          className="mb-4"
          title={$gettext(
            'Unable to detect NTP service. Please ensure chrony or systemd-timesyncd is installed.',
          )}
        />
      )}
      <Form form={form} layout="vertical" initialValues={{ servers: data.servers ?? [] }}>
        <Form.Item
          name="servers"
          label={$gettext('NTP Server')}
          rules={[requiredList($gettext('At least one NTP server is required'))]}
          extra={
            detected &&
            $gettext(
              'Current NTP service: %{ service }. Changes will be applied to system configuration.',
              { service: data.service_type === 'chrony' ? 'Chrony' : 'systemd-timesyncd' },
            )
          }
        >
          <ListInput min={1} placeholder={$gettext('Enter NTP server address')} />
        </Form.Item>
        <ModalFooter
          extra={
            <Button onClick={() => form.setFieldValue('servers', data.builtins ?? [])}>
              {$gettext('Reset to Default')}
            </Button>
          }
          onOk={handleSave}
          onCancel={onClose}
        />
      </Form>
    </>
  )
}
