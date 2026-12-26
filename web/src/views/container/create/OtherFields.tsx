import { Form, Input, InputNumber, Switch } from 'antd'

import PairInput from '@/components/common/PairInput'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'

import { pairKeys } from './rules'

export default function OtherFields() {
  return (
    <>
      <Form.Item
        name="labels"
        label={$gettext('Container Labels')}
        rules={[pairKeys($gettext('Label name'))]}
      >
        <PairInput
          keyPlaceholder={$gettext('Label name')}
          valuePlaceholder={$gettext('Label value')}
        />
      </Form.Item>
      <Form.Item
        name="tmpfs"
        label={$gettext('Tmpfs Mounts')}
        rules={[pairKeys($gettext('Container path'))]}
      >
        <PairInput
          separator=":"
          keyPlaceholder={$gettext('Container path')}
          valuePlaceholder={$gettext('Mount options, e.g., size=64m')}
        />
      </Form.Item>
      <FormGrid columns={4} className="max-md:grid-cols-2">
        <Form.Item
          className="col-span-2"
          name="stop_signal"
          label={$gettext('Stop Signal')}
          extra={$gettext('Optional, uses the image default if empty')}
        >
          <Input />
        </Form.Item>
        <Form.Item name="stop_timeout" label={$gettext('Stop Timeout (s)')}>
          <InputNumber className="w-full" min={0} />
        </Form.Item>
        <Form.Item name="auto_remove" label={$gettext('Auto Remove')}>
          <Switch />
        </Form.Item>
      </FormGrid>
    </>
  )
}
