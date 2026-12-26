import { Flex, Tag } from 'antd'

interface TagListProps {
  items?: string[] | null
  /** 没有内容时显示 */
  fallback?: string
}

/** 地址、端口这类多值内容，过长时折行 */
export default function TagList({ items, fallback = '-' }: TagListProps) {
  if (!items?.length) return fallback
  return (
    <Flex wrap align="center" gap="small">
      {items.map((item) => (
        <Tag key={item} className="wrap-anywhere whitespace-normal">
          {item}
        </Tag>
      ))}
    </Flex>
  )
}
