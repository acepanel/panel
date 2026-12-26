import { Form } from 'antd'
import type { MouseEvent } from 'react'

import AppButton, { type AppButtonProps } from './AppButton'

interface SubmitButtonProps extends Omit<AppButtonProps, 'onClick'> {
  /** 在表单内时先校验，通过才执行 */
  onSubmit: () => unknown
}

/** 表单的提交按钮，在表单内按回车即触发；同一表单的次要提交按钮传 htmlType="button" */
export default function SubmitButton({ onSubmit, ...props }: SubmitButtonProps) {
  const form = Form.useFormInstance()

  const handleClick = (e: MouseEvent<HTMLElement>) => {
    // 弹窗会继承外层的表单上下文，以按钮实际所在的表单为准
    const inForm = (e.currentTarget as HTMLButtonElement).form
    if (!inForm) return onSubmit()
    // 原生提交会再校验一次，使这次的结果作废
    e.preventDefault()
    // 未通过时由 Form 自己滚动到第一个错误字段
    return form.validateFields().then(
      () => onSubmit(),
      () => form.submit(),
    )
  }

  return <AppButton type="primary" htmlType="submit" {...props} onClick={handleClick} />
}
