import { Flex, Typography } from 'antd'
import type { ReactNode } from 'react'

interface StackedCellProps {
  /** 首行，文字放不下时截断并在悬停时显示全文 */
  children: ReactNode
  /** 首行为链接时的动作 */
  onClick?: () => void
  /** 第二行的说明，没有时不占位 */
  note?: ReactNode
}

/** 单元格里的一项内容和它的说明 */
export default function StackedCell({ children, onClick, note }: StackedCellProps) {
  return (
    <Flex vertical className="min-w-0">
      {typeof children === 'string' ? (
        <Typography.Text ellipsis={{ tooltip: children }}>
          {onClick ? <a onClick={onClick}>{children}</a> : children}
        </Typography.Text>
      ) : (
        children
      )}
      {note && (
        <Typography.Text
          type="secondary"
          className="text-xs tabular-nums"
          ellipsis={{ tooltip: true }}
        >
          {note}
        </Typography.Text>
      )}
    </Flex>
  )
}
