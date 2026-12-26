import { Form, Typography, type FormItemProps } from 'antd'

import { $gettext } from '@/utils/gettext'

export interface TuneItemProps extends FormItemProps {
  /** 末尾括号里的参数名用次要色 */
  label: string
  /** 改过的参数传原值，显示在输入框下方 */
  original?: string
}

/** 参数调优的一项 */
export default function TuneItem({ label, original, ...props }: TuneItemProps) {
  const [, name = label, param] = label.match(/^(.*?)\s*[(（]([^()（）]+)[)）]$/) ?? []

  return (
    <Form.Item
      // 参数名很长时截断，标签始终占一行，同行的输入框才能对齐
      label={
        <span title={label} className="flex max-w-full gap-2">
          <span className="shrink-0">{name}</span>
          {param && (
            <Typography.Text type="secondary" className="truncate">
              {param}
            </Typography.Text>
          )}
        </span>
      }
      extra={
        original !== undefined &&
        $gettext('Current value: %{ value }', { value: original || $gettext('None') })
      }
      {...props}
    />
  )
}
