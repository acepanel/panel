import { useQuery } from '@tanstack/react-query'
import { Form, Input, InputNumber, Radio, Select, Typography } from 'antd'

import fail2ban from '@/api/apps/fail2ban'
import { fetchWebsites } from '@/api/panel/website'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { toOptions } from '@/utils/options'

interface AddJailModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}

export default function AddJailModal({ open, onOpenChange, onSaved }: AddJailModalProps) {
  return (
    <AppModal open={open} onOpenChange={onOpenChange} title={$gettext('Add Rule')}>
      <Content onSaved={onSaved} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

interface ContentProps extends Pick<AddJailModalProps, 'onSaved'> {
  onClose: () => void
}

function Content(props: ContentProps) {
  const { data, error, refetch } = useQuery({
    queryKey: ['website', 'fetchWebsites'],
    queryFn: () => muteAlert(() => fetchWebsites()),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />
  return <AddForm websites={data.map(({ name }) => name)} {...props} />
}

/** 各类规则的推荐阈值 */
const thresholds = {
  service: { maxretry: 5, findtime: 300, bantime: 3600 },
  cc: { maxretry: 300, findtime: 60, bantime: 600 },
  path: { maxretry: 30, findtime: 300, bantime: 600 },
}

type ThresholdField = keyof typeof thresholds.service

const defaultModel = (websites: string[]) => ({
  name: 'ssh',
  type: websites.length > 0 ? ('website' as const) : ('service' as const),
  ...thresholds[websites.length > 0 ? 'cc' : 'service'],
  website_name: websites[0],
  website_mode: 'cc' as const,
  website_path: '/',
})

interface Model extends Record<ThresholdField, number> {
  name: string
  type: 'website' | 'service'
  website_name?: string
  website_mode: 'cc' | 'path'
  website_path: string
}

function AddForm({ websites, onSaved, onClose }: ContentProps & { websites: string[] }) {
  const [form] = Form.useForm<Model>()

  // 改过的阈值不覆盖
  const handleChange = (changed: Partial<Model>, { type, website_mode }: Model) => {
    if (!changed.type && !changed.website_mode) return
    const next = thresholds[type === 'service' ? 'service' : (website_mode ?? 'cc')]
    form.setFields(
      (Object.keys(next) as ThresholdField[])
        .filter((name) => !form.isFieldTouched(name))
        .map((name) => ({ name, value: next[name], touched: false })),
    )
  }

  const handleSubmit = async () => {
    await fail2ban.add(form.getFieldsValue(true))
    onSaved()
    message.success($gettext('Added successfully'))
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={defaultModel(websites)}
      onValuesChange={handleChange}
    >
      <Form.Item name="type" label={$gettext('Type')}>
        <Radio.Group
          optionType="button"
          options={[
            { label: $gettext('Website'), value: 'website' },
            { label: $gettext('Service'), value: 'service' },
          ]}
        />
      </Form.Item>
      <TargetFields websites={websites} />
      <ThresholdFields names={['maxretry', 'findtime', 'bantime']} />
      <ModalFooter okText={$gettext('Add')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}

function TargetFields({ websites }: { websites: string[] }) {
  const type = Form.useWatch('type')
  const mode = Form.useWatch('website_mode')
  const portTip = $gettext(
    'Protected ports are automatically obtained. If you modify the port corresponding to a rule, please delete and re-add the rule, otherwise protection may not be effective',
  )

  if (type === 'service') {
    return (
      <Form.Item name="name" label={$gettext('Service')} extra={portTip}>
        <Select
          options={[
            { label: 'SSH', value: 'ssh' },
            { label: 'MySQL', value: 'mysql' },
            { label: 'Pure-Ftpd', value: 'pure-ftpd' },
          ]}
        />
      </Form.Item>
    )
  }
  return (
    <>
      <Form.Item
        name="website_name"
        label={$gettext('Website')}
        rules={[{ required: true }]}
        extra={portTip}
      >
        <Select showSearch options={toOptions(websites)} placeholder={$gettext('Select Website')} />
      </Form.Item>
      <FormGrid columns={2}>
        <Form.Item name="website_mode" label={$gettext('Protection Mode')}>
          <Radio.Group
            optionType="button"
            options={[
              { label: 'CC', value: 'cc' },
              { label: $gettext('Path'), value: 'path' },
            ]}
          />
        </Form.Item>
        {mode === 'path' && (
          <Form.Item
            name="website_path"
            label={$gettext('Protection Path')}
            rules={[{ required: true }]}
          >
            <Input />
          </Form.Item>
        )}
      </FormGrid>
    </>
  )
}

/** names 依次为次数、查找时间、封禁时间的字段名 */
export function ThresholdFields({ names }: { names: [string, string, string] }) {
  const [retry, find, ban] = names

  return (
    <>
      <FormGrid columns={3}>
        <Form.Item name={retry} label={$gettext('Max Retries')} rules={[{ required: true }]}>
          <InputNumber className="w-full" min={1} />
        </Form.Item>
        <Form.Item name={find} label={$gettext('Find Time')} rules={[{ required: true }]}>
          <InputNumber className="w-full" min={1} suffix={$gettext('sec')} />
        </Form.Item>
        <Form.Item name={ban} label={$gettext('Ban Time')} rules={[{ required: true }]}>
          <InputNumber className="w-full" min={1} suffix={$gettext('sec')} />
        </Form.Item>
      </FormGrid>
      <Typography.Paragraph type="secondary">
        {$gettext(
          'If an IP exceeds the maximum retries within the find time (seconds), it will be banned for the ban time (seconds)',
        )}
      </Typography.Paragraph>
    </>
  )
}
