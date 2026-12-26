import { Popconfirm, type PopconfirmProps } from 'antd'
import { useEffect, useState, type ReactElement, type ReactNode } from 'react'

import { useAsyncPending } from '@/hooks/useAsyncPending'
import { $gettext } from '@/utils/gettext'

import { ConfirmPendingContext } from './confirmPending'

export interface ConfirmDialogProps extends Pick<
  PopconfirmProps,
  'disabled' | 'placement' | 'getPopupContainer'
> {
  type?: 'normal' | 'danger' | 'delete'
  /** 倒计时秒数，归零前不能确认 */
  countdown?: number
  /** 缺省只显示 content */
  title?: string
  content: ReactNode
  okText?: string
  onConfirm: () => unknown
  /** 触发按钮，须是 AppButton */
  children: ReactElement
}

/** 确认气泡，确认后立即收起，请求期间触发按钮保持加载 */
export default function ConfirmDialog({
  type = 'normal',
  countdown = 0,
  title,
  content,
  okText = type === 'delete' ? $gettext('Delete') : $gettext('Confirm'),
  onConfirm,
  children,
  ...props
}: ConfirmDialogProps) {
  const [remain, setRemain] = useState(0)
  const [pending, run] = useAsyncPending()
  const counting = remain > 0

  useEffect(() => {
    if (!counting) return
    const timer = setInterval(() => setRemain((value) => value - 1), 1000)
    return () => clearInterval(timer)
  }, [counting])

  const body = <div className="max-w-70 wrap-anywhere">{content}</div>

  return (
    <ConfirmPendingContext value={pending}>
      <Popconfirm
        {...props}
        icon={null}
        title={title ?? body}
        description={title && body}
        okText={counting ? `${okText} (${remain}s)` : okText}
        okButtonProps={{ danger: type !== 'normal', disabled: counting }}
        cancelText={$gettext('Cancel')}
        destroyOnHidden
        // 不返回 Promise，让气泡立即收起
        onConfirm={() => void run(onConfirm)}
        onOpenChange={(open) => setRemain(open ? countdown : 0)}
      >
        {children}
      </Popconfirm>
    </ConfirmPendingContext>
  )
}
