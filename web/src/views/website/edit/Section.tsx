import { Flex, Switch, Typography } from 'antd'
import type { ReactNode } from 'react'

interface SectionProps {
  title: string
  description?: string
  /** 标题右侧的操作 */
  extra?: ReactNode
  children?: ReactNode
}

/** 弹窗里的一组设置，各组放进 divide-y 的容器 */
export default function Section({ title, description, extra, children }: SectionProps) {
  return (
    <section className="py-5 first:pt-0 last:pb-0">
      <Flex align="center" justify="space-between" gap="large">
        <Flex vertical>
          <span className="font-semibold">{title}</span>
          {description && <Typography.Text type="secondary">{description}</Typography.Text>}
        </Flex>
        {extra}
      </Flex>
      {children && <div className="mt-4">{children}</div>}
    </section>
  )
}

interface SwitchSectionProps extends Omit<SectionProps, 'extra'> {
  checked: boolean
  onChange: (checked: boolean) => void
}

/** 由标题右侧的开关启用的一组 */
export function SwitchSection({ checked, onChange, ...props }: SwitchSectionProps) {
  return (
    <Section
      {...props}
      extra={<Switch aria-label={props.title} checked={checked} onChange={onChange} />}
    />
  )
}
