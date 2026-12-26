import { Form } from 'antd'
import { useState, type MouseEvent } from 'react'

import AppButton, { type AppButtonProps } from './AppButton'

interface SubmitButtonProps extends Omit<AppButtonProps, 'onClick'> {
  /** 在表单内时先校验，通过才执行，返回 false 表示取消 */
  onSubmit: () => unknown
  /** 没有修改，不能提交，上次提交失败时除外 */
  clean?: boolean
}

/** 表单的提交按钮，在表单内按回车即触发；同一表单的次要提交按钮传 htmlType="button" */
export default function SubmitButton({ onSubmit, clean, disabled, ...props }: SubmitButtonProps) {
  const form = Form.useFormInstance()
  // 失败时服务端可能已写入，改回原样后仍须能提交
  const [failed, setFailed] = useState(false)

  const submit = async () => {
    try {
      if ((await onSubmit()) !== false) setFailed(false)
    } catch (error) {
      setFailed(true)
      throw error
    }
  }

  const handleClick = (e: MouseEvent<HTMLElement>) => {
    // 弹窗会继承外层的表单上下文，以按钮实际所在的表单为准
    const inForm = (e.currentTarget as HTMLButtonElement).form
    if (!inForm) return submit()
    // 原生提交会再校验一次，使这次的结果作废
    e.preventDefault()
    // 未通过时由 Form 自己滚动到第一个错误字段
    return form.validateFields().then(submit, () => form.submit())
  }

  return (
    <AppButton
      type="primary"
      htmlType="submit"
      {...props}
      disabled={disabled || (clean && !failed)}
      onClick={handleClick}
    />
  )
}
