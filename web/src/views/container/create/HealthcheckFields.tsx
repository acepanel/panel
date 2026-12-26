import { Form, Input, InputNumber } from 'antd'

import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'

export default function HealthcheckFields() {
  return (
    <>
      <Form.Item
        name={['healthcheck', 'test']}
        label={$gettext('Command')}
        extra={$gettext(
          'Leave empty to use the health check defined in the image. Durations and retries set to 0 use the defaults.',
        )}
      >
        <TestInput />
      </Form.Item>
      <FormGrid columns={4} className="max-md:grid-cols-2">
        <Form.Item name={['healthcheck', 'interval']} label={$gettext('Interval (s)')}>
          <InputNumber className="w-full" min={0} />
        </Form.Item>
        <Form.Item name={['healthcheck', 'timeout']} label={$gettext('Timeout (s)')}>
          <InputNumber className="w-full" min={0} />
        </Form.Item>
        <Form.Item name={['healthcheck', 'start_period']} label={$gettext('Start Period (s)')}>
          <InputNumber className="w-full" min={0} />
        </Form.Item>
        <Form.Item name={['healthcheck', 'retries']} label={$gettext('Retry Count')}>
          <InputNumber className="w-full" min={0} />
        </Form.Item>
      </FormGrid>
    </>
  )
}

interface TestInputProps {
  id?: string
  value?: string[]
  onChange?: (value: string[]) => void
}

/** 编辑后写成 CMD-SHELL 形式，未编辑时保留原始 Test */
function TestInput({ id, value = [], onChange }: TestInputProps) {
  const [type, ...args] = value
  return (
    <Input
      id={id}
      value={type === 'CMD' || type === 'CMD-SHELL' ? args.join(' ') : ''}
      placeholder={$gettext('e.g., curl -f http://localhost/ || exit 1')}
      onChange={(e) => onChange?.(e.target.value ? ['CMD-SHELL', e.target.value] : [])}
    />
  )
}
