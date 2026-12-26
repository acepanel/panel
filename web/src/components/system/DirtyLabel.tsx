import { Badge } from 'antd'
import type { ReactNode } from 'react'

import { usePx } from '@/design/scale'

interface DirtyLabelProps {
  dirty: boolean
  children: ReactNode
}

/** 标签名，内容有未保存的修改时带圆点 */
export default function DirtyLabel({ dirty, children }: DirtyLabelProps) {
  const px = usePx()
  if (!dirty) return children

  return (
    <Badge
      dot
      status="warning"
      offset={[px(6), px(4)]}
      className="text-[length:inherit] text-inherit"
    >
      {children}
    </Badge>
  )
}
