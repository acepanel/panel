import type { ReactNode } from 'react'

import { $gettext } from '@/utils/gettext'

interface ConfirmContentProps {
  children: ReactNode
  /** 操作对象的补充信息 */
  detail?: string
  /** 操作对象所在的服务器 */
  server: string
}

export default function ConfirmContent({ children, detail, server }: ConfirmContentProps) {
  return (
    <>
      <div>{children}</div>
      {detail && <div className="mt-1 text-text-secondary">{detail}</div>}
      <div className="mt-1 text-text-secondary">
        {$gettext('Server')}: {server}
      </div>
    </>
  )
}
