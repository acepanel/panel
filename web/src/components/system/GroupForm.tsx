import { Form, type FormInstance, type FormProps } from 'antd'

import { $gettext } from '@/utils/gettext'

import FormSection, { type FormSectionProps } from './FormSection'
import SubmitButton from './SubmitButton'

interface GroupSectionProps<T> extends Omit<FormSectionProps, 'actions'> {
  /** 已保存的值，显示的字段有修改时才可提交 */
  saved: T
  onSave: (values: T) => unknown
  /** 保存后会重启服务 */
  restart?: boolean
  okText?: string
}

interface GroupFormProps<T> extends GroupSectionProps<T> {
  form?: FormInstance<T>
  onValuesChange?: FormProps<T>['onValuesChange']
}

/** 一组字段一起提交的设置卡片，只有一个字段时用 SaveField */
export default function GroupForm<T extends object>({
  form,
  onValuesChange,
  ...props
}: GroupFormProps<T>) {
  return (
    <Form form={form} layout="vertical" initialValues={props.saved} onValuesChange={onValuesChange}>
      <GroupSection {...props} />
    </Form>
  )
}

function GroupSection<T extends object>({
  saved,
  onSave,
  restart,
  okText = restart ? $gettext('Save and Restart') : $gettext('Save'),
  ...props
}: GroupSectionProps<T>) {
  const form = Form.useFormInstance<T>()
  const values = Form.useWatch([], form)
  const dirty =
    !!values && Object.entries(values).some(([name, value]) => value !== saved[name as keyof T])

  return (
    <FormSection
      {...props}
      actions={
        <SubmitButton disabled={!dirty} onSubmit={() => onSave(form.getFieldsValue(true))}>
          {okText}
        </SubmitButton>
      }
    />
  )
}
