import { Flex, Popover, Tag } from 'antd'

interface RestTagProps {
  /** 悬浮列表里的全部项 */
  items: string[]
  /** 已经显示的数量 */
  shown: number
}

/** 显示为 +N，悬停列出全部 */
export function RestTag({ items, shown }: RestTagProps) {
  if (items.length <= shown) return null

  return (
    <Popover
      placement="bottomLeft"
      content={
        <div className="flex max-h-70 cus-scroll-y flex-col gap-1">
          {items.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
      }
    >
      <Tag className="shrink-0 cursor-default">+{items.length - shown}</Tag>
    </Popover>
  )
}

/** 表格里的多个名称，只显示前两个，没有时为 - */
export default function OverflowTags({ items }: { items: string[] }) {
  if (items.length === 0) return '-'

  return (
    <Flex gap="small" align="center">
      {items.slice(0, 2).map((item) => (
        <Tag key={item} className="min-w-0 truncate" title={item}>
          {item}
        </Tag>
      ))}
      <RestTag items={items} shown={2} />
    </Flex>
  )
}
