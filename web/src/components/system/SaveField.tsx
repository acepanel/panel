import { Flex, Form, type FormItemProps } from 'antd'
import { useId, type ReactNode } from 'react'

import { $gettext } from '@/utils/gettext'

import SubmitButton from './SubmitButton'

interface SaveFieldProps<Value> extends Pick<FormItemProps, 'extra' | 'rules'> {
  label: string
  /** 已保存的值，与它相同时不能提交 */
  saved: Value
  onSave: (value: Value) => unknown
  /** 保存后会重启服务 */
  restart?: boolean
  okText?: ReactNode
  /** 提交后清空，用于重置密码这类不回显的项 */
  resetOnSave?: boolean
  /** 输入控件，由表单注入 value 和 onChange */
  children: ReactNode
}

/** 单独保存的一项设置，按钮跟在输入框后，在 FormGrid 里占一格 */
export default function SaveField<Value>({
  label,
  extra,
  rules,
  saved,
  onSave,
  resetOnSave,
  restart,
  okText = restart ? $gettext('Save and Restart') : $gettext('Save'),
  children,
}: SaveFieldProps<Value>) {
  const id = useId()
  const [form] = Form.useForm()
  const values = Form.useWatch([], form)

  const handleSave = async () => {
    await onSave(form.getFieldValue('value'))
    if (resetOnSave) form.resetFields()
  }

  return (
    <Form form={form} name={id} layout="vertical" initialValues={{ value: saved }}>
      <Form.Item label={label} htmlFor={`${id}_value`} extra={extra}>
        <Flex wrap gap="small">
          <div className="min-w-[min(100%,14rem)] flex-1">
            <Form.Item name="value" noStyle rules={rules} messageVariables={{ label }}>
              {children}
            </Form.Item>
          </div>
          <SubmitButton disabled={!values || values.value === saved} onSubmit={handleSave}>
            {okText}
          </SubmitButton>
        </Flex>
      </Form.Item>
    </Form>
  )
}
