import clsx from 'clsx'
import type { ReactNode } from 'react'

const columnClasses = {
  1: '',
  2: 'md:grid-cols-2',
  3: 'md:grid-cols-3',
  4: 'md:grid-cols-4',
}

interface FormGridProps {
  children: ReactNode
  /** 弹窗和嵌套卡片里的列数，手机上都是一列；缺省为页面表单的平时两列、宽屏三列 */
  columns?: keyof typeof columnClasses
  /** 后面没有内容时抵消末行表单项的下边距 */
  flush?: boolean
  className?: string
}

/** 字段栅格，占整行的写 col-span-full */
export default function FormGrid({ children, columns, flush, className }: FormGridProps) {
  return (
    <div
      className={clsx(
        'grid gap-x-6',
        columns ? columnClasses[columns] : 'md:grid-cols-2 2xl:grid-cols-3',
        flush && '-mb-6',
        className,
      )}
    >
      {children}
    </div>
  )
}
