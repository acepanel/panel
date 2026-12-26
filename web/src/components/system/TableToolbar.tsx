import { Flex } from 'antd'
import clsx from 'clsx'
import type { ReactNode } from 'react'

import styles from './TableToolbar.module.css'

interface TableToolbarProps {
  /** 左侧操作按钮，主按钮在前 */
  children?: ReactNode
  /** 右侧筛选、搜索与刷新，没有操作按钮时靠左排 */
  extra?: ReactNode
}

/** 手机上动作一行、筛选两个一排、搜索整行，页面不必写手机宽度 */
export default function TableToolbar({ children, extra }: TableToolbarProps) {
  return (
    <Flex wrap gap="small" className="mb-4">
      {children && (
        <Flex wrap align="center" gap="small" className={styles.actions}>
          {children}
        </Flex>
      )}
      {/* 占满本行剩余宽度，放不下时整体换行 */}
      {extra && (
        <Flex
          wrap
          align="center"
          justify={children ? 'end' : 'start'}
          gap="small"
          className={clsx(styles.extra, styles.filters, !children && styles.only)}
        >
          {extra}
        </Flex>
      )}
    </Flex>
  )
}
