import { Button, type ButtonProps } from 'antd'
import { useContext, type MouseEvent } from 'react'

import { useAsyncPending } from '@/hooks/useAsyncPending'

import { ConfirmPendingContext } from './confirmPending'

export interface AppButtonProps extends Omit<ButtonProps, 'loading' | 'onClick'> {
  loading?: boolean
  onClick?: (e: MouseEvent<HTMLElement>) => unknown
}

/** onClick 返回 Promise 时，结束前保持加载 */
export default function AppButton({ loading, onClick, ...props }: AppButtonProps) {
  const confirming = useContext(ConfirmPendingContext)
  const [pending, run] = useAsyncPending()
  const busy = loading || confirming || pending

  return (
    <Button
      {...props}
      loading={busy}
      onClick={(e) => run(() => onClick?.(e))}
      // 加载中 onClick 不触发，须在此阻止冒泡
      onClickCapture={(e) => busy && e.stopPropagation()}
    />
  )
}
