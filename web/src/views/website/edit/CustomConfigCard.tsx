import { Form, Input, Select, Tag } from 'antd'
import { memo } from 'react'

import CommonEditor from '@/components/common/CommonEditor'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'

import type { CustomConfig, RuleProps } from './setting'

const scopeOptions = () => [
  { label: $gettext('This Website'), value: 'site' },
  { label: $gettext('Global'), value: 'shared' },
]

export function CustomConfigSummary({ value }: { value: CustomConfig }) {
  return (
    <>
      <span className="truncate font-semibold">{value.name}</span>
      <Tag className="shrink-0">
        {scopeOptions().find((option) => option.value === value.scope)?.label ?? value.scope}
      </Tag>
    </>
  )
}

export default memo(function CustomConfigCard({
  value,
  editor,
  features,
}: RuleProps<CustomConfig>) {
  const patch = (next: Partial<CustomConfig>) => editor.patch(value._id, next)

  return (
    <>
      <FormGrid columns={2}>
        <Form.Item
          label={$gettext('Name')}
          extra={$gettext('Config name (letters, numbers, underscore, hyphen)')}
        >
          <Input value={value.name} onChange={(e) => patch({ name: e.target.value })} />
        </Form.Item>
        <Form.Item label={$gettext('Scope')}>
          <Select
            value={value.scope}
            options={scopeOptions()}
            onChange={(scope) => patch({ scope })}
          />
        </Form.Item>
      </FormGrid>
      <Form.Item label={$gettext('Content')} className="mb-0">
        <CommonEditor
          height="30vh"
          lang={features.lang}
          value={value.content}
          onChange={(content) => patch({ content })}
        />
      </Form.Item>
    </>
  )
})
