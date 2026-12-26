import { Form, Segmented } from 'antd'

import { $gettext } from '@/utils/gettext'

import { websiteTypes } from './websiteTypes'

interface Props {
  value: string
  onChange: (type: string) => void
}

export default function TypeField({ value, onChange }: Props) {
  return (
    <Form.Item label={$gettext('Website Type')}>
      <Segmented block options={websiteTypes()} value={value} onChange={onChange} />
    </Form.Item>
  )
}
