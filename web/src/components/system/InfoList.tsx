import { Descriptions, type DescriptionsProps } from 'antd'
import type { ReactNode } from 'react'

interface InfoListProps extends Pick<DescriptionsProps, 'column'> {
  /** 没有值的项不显示，第三项写 filled 时占满本行剩余宽度 */
  items: [label: string, value: ReactNode, span?: 'filled'][]
  /** 所有项都没有值时显示 */
  fallback?: ReactNode
}

/** 卡片里的一组键值信息，列宽均分，上下各组对齐 */
export default function InfoList({
  items,
  column = { xs: 1, md: 2, xl: 3 },
  fallback,
}: InfoListProps) {
  const visible = items.filter(([, value]) => value || value === 0)
  if (visible.length === 0) return fallback

  return (
    <Descriptions
      size="small"
      column={column}
      classNames={{ content: 'wrap-anywhere' }}
      items={visible.map(([label, children, span], key) => ({ key, label, children, span }))}
    />
  )
}
