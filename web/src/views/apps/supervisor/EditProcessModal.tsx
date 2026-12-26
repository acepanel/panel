import { useQuery } from '@tanstack/react-query'
import { Form, Input, Select, Tabs, Typography } from 'antd'
import { useState } from 'react'

import supervisor from '@/api/apps/supervisor'
import CommonEditor from '@/components/common/CommonEditor'
import PathPicker from '@/components/common/PathPicker'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

interface EditProcessModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  name: string
  onSaved: () => void
}

export default function EditProcessModal({
  open,
  onOpenChange,
  name,
  onSaved,
}: EditProcessModalProps) {
  return (
    <AppModal
      size="lg"
      fill
      open={open}
      onOpenChange={onOpenChange}
      title={`${$gettext('Process Configuration')} - ${name}`}
    >
      <Content name={name} onSaved={onSaved} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

interface ContentProps extends Pick<EditProcessModalProps, 'name' | 'onSaved'> {
  onClose: () => void
}

function Content({ name, onSaved, onClose }: ContentProps) {
  const { data, error, refetch } = useQuery({
    queryKey: ['supervisor', 'processConfig', name],
    queryFn: async () => {
      const [config, setting] = await muteAlert(() =>
        Promise.all([supervisor.processConfig(name), supervisor.processSetting(name)]),
      )
      return { config, setting }
    },
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />
  return <EditForm name={name} initial={data} onSaved={onSaved} onClose={onClose} />
}

interface EditFormProps extends ContentProps {
  initial: { config: string; setting: any }
}

function EditForm({ name, initial, onSaved, onClose }: EditFormProps) {
  const [form] = Form.useForm()
  const [config, setConfig] = useState(initial.config)
  const [tab, setTab] = useState('setting')

  // 只保存当前标签页的内容
  const handleSave = async () => {
    await (tab === 'setting'
      ? supervisor.saveProcessSetting(name, form.getFieldsValue(true))
      : supervisor.saveProcessConfig(name, config))
    onSaved()
    message.success($gettext('Saved successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={initial.setting}>
      <Tabs
        destroyOnHidden
        more={{ trigger: ['click'] }}
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: 'setting',
            label: $gettext('Parameter Settings'),
            children: (
              <>
                <Typography.Paragraph type="secondary">
                  {$gettext('Leave a field empty to comment out the option and use the default.')}
                </Typography.Paragraph>
                <SettingFields />
              </>
            ),
          },
          {
            key: 'config',
            label: $gettext('Raw Configuration'),
            children: <CommonEditor value={config} onChange={setConfig} />,
          },
        ]}
      />
      <ModalFooter okText={$gettext('Save and Restart')} onOk={handleSave} onCancel={onClose} />
    </Form>
  )
}

// 留空的项按未设置提交
const clearable = {
  getValueProps: (value: string) => ({ value: value || undefined }),
  normalize: (value?: string) => value ?? '',
}

function SettingFields() {
  const boolOptions = [
    { label: $gettext('Yes'), value: 'true' },
    { label: $gettext('No'), value: 'false' },
  ]

  return (
    <>
      <Form.Item
        name="command"
        label={$gettext('Start Command (command)')}
        rules={[{ required: true }]}
      >
        <Input />
      </Form.Item>
      <Form.Item name="directory" label={$gettext('Working Directory (directory)')}>
        <PathPicker dir />
      </Form.Item>
      <FormGrid columns={2}>
        <Form.Item name="user" label={$gettext('Run As User (user)')}>
          <Input />
        </Form.Item>
        <Form.Item name="numprocs" label={$gettext('Number of Processes (numprocs)')}>
          <Input placeholder="1" />
        </Form.Item>
        <Form.Item name="priority" label={$gettext('Priority (priority)')}>
          <Input placeholder="999" />
        </Form.Item>
        <Form.Item name="autostart" label={$gettext('Start On Boot (autostart)')} {...clearable}>
          <Select allowClear options={boolOptions} />
        </Form.Item>
        <Form.Item name="autorestart" label={$gettext('Auto Restart (autorestart)')} {...clearable}>
          <Select
            allowClear
            options={[
              { label: $gettext('Always'), value: 'true' },
              { label: $gettext('Never'), value: 'false' },
              { label: $gettext('On Unexpected Exit'), value: 'unexpected' },
            ]}
          />
        </Form.Item>
        <Form.Item
          name="startsecs"
          label={$gettext('Seconds Before Considered Started (startsecs)')}
        >
          <Input placeholder="1" />
        </Form.Item>
        <Form.Item name="startretries" label={$gettext('Start Retries (startretries)')}>
          <Input placeholder="3" />
        </Form.Item>
        <Form.Item name="stopwaitsecs" label={$gettext('Seconds To Wait On Stop (stopwaitsecs)')}>
          <Input placeholder="10" />
        </Form.Item>
        <Form.Item
          name="stopasgroup"
          label={$gettext('Stop Whole Process Group (stopasgroup)')}
          {...clearable}
        >
          <Select allowClear options={boolOptions} />
        </Form.Item>
        <Form.Item
          name="killasgroup"
          label={$gettext('Kill Whole Process Group (killasgroup)')}
          {...clearable}
        >
          <Select allowClear options={boolOptions} />
        </Form.Item>
        <Form.Item
          name="redirect_stderr"
          label={$gettext('Merge Stderr Into Stdout (redirect_stderr)')}
          {...clearable}
        >
          <Select allowClear options={boolOptions} />
        </Form.Item>
      </FormGrid>
      <Form.Item name="stdout_logfile" label={$gettext('Log File (stdout_logfile)')}>
        <PathPicker dir={false} fallback="/var/log" />
      </Form.Item>
      <FormGrid columns={2}>
        <Form.Item
          name="stdout_logfile_maxbytes"
          label={$gettext('Log Rotate Size (stdout_logfile_maxbytes)')}
        >
          <Input placeholder="2MB" />
        </Form.Item>
        <Form.Item
          name="stdout_logfile_backups"
          label={$gettext('Log Backups (stdout_logfile_backups)')}
        >
          <Input placeholder="10" />
        </Form.Item>
      </FormGrid>
      <Form.Item name="environment" label={$gettext('Environment Variables (environment)')}>
        <Input placeholder={$gettext('e.g. KEY="value",FOO="bar"')} />
      </Form.Item>
    </>
  )
}
