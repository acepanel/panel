import { Card, Typography } from 'antd'
import type { ReactNode } from 'react'

import FormGrid, { type FormGridProps } from './FormGrid'

export interface FormSectionProps {
  /** 只有一项设置时不写，字段名即标题 */
  title?: string
  extra?: ReactNode
  /** 对整组设置的说明，单个字段的写在字段的 extra */
  description?: ReactNode
  /** 本组单独提交时的按钮，整页一起保存的用 FormActions */
  actions?: ReactNode
  /** 字段数刚好排满一行时指定，缺省随屏宽变化 */
  columns?: FormGridProps['columns']
  children: ReactNode
}

/** 一组设置，通栏卡片，字段按 FormGrid 排布 */
export default function FormSection({
  title,
  extra,
  description,
  actions,
  columns,
  children,
}: FormSectionProps) {
  return (
    <Card title={title} extra={extra}>
      {description && <Typography.Paragraph type="secondary">{description}</Typography.Paragraph>}
      <FormGrid columns={columns} flush={!actions}>
        {children}
      </FormGrid>
      {actions}
    </Card>
  )
}
