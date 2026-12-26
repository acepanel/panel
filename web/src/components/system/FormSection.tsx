import { Card, Typography } from 'antd'
import type { ReactNode } from 'react'

import FormGrid from './FormGrid'

export interface FormSectionProps {
  /** 只有一项设置时不写，字段名即标题 */
  title?: string
  extra?: ReactNode
  /** 对整组设置的说明，单个字段的写在字段的 extra */
  description?: ReactNode
  /** 本组单独提交时的按钮，整页一起保存的用 FormActions */
  actions?: ReactNode
  children: ReactNode
}

/** 一组设置，通栏卡片，字段按 FormGrid 排布 */
export default function FormSection({
  title,
  extra,
  description,
  actions,
  children,
}: FormSectionProps) {
  return (
    <Card title={title} extra={extra}>
      {description && <Typography.Paragraph type="secondary">{description}</Typography.Paragraph>}
      <FormGrid flush={!actions}>{children}</FormGrid>
      {actions}
    </Card>
  )
}
