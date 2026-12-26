import { Flex } from 'antd'
import clsx from 'clsx'
import type { ReactNode } from 'react'

import styles from './StickyBar.module.css'

interface StickyBarProps {
  children: ReactNode
  className?: string
}

/** 页面内容末尾的吸底操作栏 */
export default function StickyBar({ children, className }: StickyBarProps) {
  return (
    <Flex
      wrap
      align="center"
      gap="small"
      // 抵消页面滚动区的内边距，贴住底边
      className={clsx(
        'sticky -bottom-3 z-10 bg-bg-elevated py-3 md:-bottom-4',
        styles.bar,
        className,
      )}
    >
      {children}
    </Flex>
  )
}
