import { Form, Input, InputNumber, Select, Space, Switch } from 'antd'
import clsx from 'clsx'
import { useRef } from 'react'

import alert from '@/api/panel/alert'
import SuggestInput from '@/components/common/SuggestInput'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import ChannelSelect from './ChannelSelect'
import { useAlertTargets } from './hooks/useAlertTargets'
import { useChannels } from './hooks/useChannels'
import { alertOperators, isStatusMetric, metricOf, metricOptions, metricText } from './metrics'
import { defaultRule, fromRule, type RuleModel } from './models'

interface AlertRuleModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 修改时传入的列表行 */
  rule?: any
}

export default function AlertRuleModal({ open, onOpenChange, rule }: AlertRuleModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={rule ? [$gettext('Edit Rule'), rule.name].join(' - ') : $gettext('Add Rule')}
    >
      <RuleForm rule={rule} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const defaultConditions: Record<string, { operator: string; threshold: number }> = {
  cert_expire: { operator: 'lt', threshold: 7 },
  website_expire: { operator: 'lt', threshold: 7 },
  load1: { operator: 'gt', threshold: 10 },
  load5: { operator: 'gt', threshold: 10 },
  load15: { operator: 'gt', threshold: 10 },
  disk_read: { operator: 'gt', threshold: 100 },
  disk_write: { operator: 'gt', threshold: 100 },
  net_in: { operator: 'gt', threshold: 100 },
  net_out: { operator: 'gt', threshold: 100 },
  website_5xx: { operator: 'gt', threshold: 10 },
  website_error: { operator: 'gt', threshold: 5 },
}

const conditionOf = (type: string) => {
  // 与后端 normalizeRule 保持一致
  if (isStatusMetric(type)) return { operator: 'gte', threshold: 1 }
  return defaultConditions[type] ?? { operator: 'gt', threshold: 90 }
}

const required = [{ required: true }]

interface RuleFormProps {
  rule?: any
  onClose: () => void
}

function RuleForm({ rule, onClose }: RuleFormProps) {
  // 新建时默认选中全部启用的渠道
  const { data: channels, error, refetch } = useChannels()
  const [form] = Form.useForm<RuleModel>()
  // 新建时名称跟随指标，手改后不再跟随
  const renamed = useRef(!!rule)

  const handleValuesChange = (changed: Partial<RuleModel>) => {
    const { type } = changed
    if (type) form.setFieldsValue({ target: '', ...conditionOf(type) })
    if ('name' in changed) renamed.current = true
    if (!renamed.current) form.setFieldValue('name', metricText(form.getFieldsValue(true)))
  }

  const handleSubmit = async () => {
    const values: RuleModel = form.getFieldsValue(true)
    await (rule ? alert.updateRule(rule.id, values) : alert.createRule(values))
    void queryClient.invalidateQueries({ queryKey: ['alert', 'rules'] })
    message.success($gettext('Saved successfully'))
    onClose()
  }

  if (!channels) return <LoadState error={error} onRetry={refetch} />

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={
        rule
          ? fromRule(rule)
          : {
              ...defaultRule(),
              channels: channels.filter(({ enabled }) => enabled).map(({ id }) => id),
            }
      }
      onValuesChange={handleValuesChange}
    >
      <MetricFields />
      <FormGrid columns={2}>
        <Form.Item name="duration" label={$gettext('Trigger After')} rules={required}>
          <InputNumber
            className="w-full"
            min={1}
            max={60}
            suffix={$gettext('consecutive checks')}
          />
        </Form.Item>
        <Form.Item name="silence" label={$gettext('Silence Period')} rules={required}>
          <InputNumber className="w-full" min={0} max={1440} suffix={$gettext('minutes')} />
        </Form.Item>
      </FormGrid>
      <div className="-mt-4 mb-6 text-text-tertiary">
        {$gettext(
          'Metrics are checked every minute. The alert fires only after the condition holds for the configured consecutive checks, and is not repeated within the silence period.',
        )}
      </div>
      <Form.Item
        name="channels"
        label={$gettext('Notify Channels')}
        extra={$gettext('Record only when empty')}
      >
        <ChannelSelect />
      </Form.Item>
      <FormGrid columns={2}>
        <Form.Item name="name" label={$gettext('Name')} rules={required}>
          <Input placeholder={$gettext('Rule name')} />
        </Form.Item>
        <Form.Item name="enabled" label={$gettext('Enabled')}>
          <Switch />
        </Form.Item>
      </FormGrid>
      <ModalFooter
        okText={rule ? $gettext('Save') : $gettext('Add')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

/** 指标、对象与触发条件 */
function MetricFields() {
  const form = Form.useFormInstance()
  const type: string = Form.useWatch('type', form) ?? form.getFieldValue('type')
  const { target, placeholder, unit } = metricOf(type)

  return (
    <FormGrid columns={2}>
      <Form.Item
        name="type"
        label={$gettext('Metric')}
        rules={required}
        className={clsx(!target && 'col-span-full')}
      >
        <Select showSearch={{ optionFilterProp: 'label' }} options={metricOptions()} />
      </Form.Item>
      {target && (
        <Form.Item
          name="target"
          label={$gettext('Target')}
          rules={[{ required: target === 'required' }]}
        >
          <TargetInput type={type} placeholder={placeholder} />
        </Form.Item>
      )}
      {!isStatusMetric(type) && (
        <Form.Item label={$gettext('Condition')} required className="col-span-full">
          <Space.Compact block>
            <Form.Item name="operator" noStyle>
              <Select className="w-1/2" options={alertOperators()} />
            </Form.Item>
            <Form.Item name="threshold" noStyle rules={required}>
              <InputNumber className="flex-1" min={0} suffix={unit} />
            </Form.Item>
          </Space.Compact>
        </Form.Item>
      )}
    </FormGrid>
  )
}

interface TargetInputProps {
  id?: string
  type: string
  value?: string
  onChange?: (value: string) => void
  placeholder?: string
}

/** 可从现有对象中选，也可手填 */
function TargetInput({ type, ...props }: TargetInputProps) {
  // 回车选中首个同前缀的候选，排序后完全匹配的在最前
  const targets = [...new Set(useAlertTargets(type))].toSorted()

  return <SuggestInput {...props} filter options={targets.map((value) => ({ value }))} />
}
