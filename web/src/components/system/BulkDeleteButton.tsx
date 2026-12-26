import type { ReactNode } from 'react'

import { $gettext } from '@/utils/gettext'

import AppButton from './AppButton'
import ConfirmDialog from './ConfirmDialog'

interface BulkDeleteButtonProps {
  /** 已勾选的数量，为 0 时禁用 */
  count: number
  onConfirm: () => unknown
  content?: ReactNode
  /** 倒计时秒数，归零前不能确认 */
  countdown?: number
}

export default function BulkDeleteButton({
  count,
  onConfirm,
  content = $gettext('Are you sure you want to delete %{count} items?', { count }),
  countdown,
}: BulkDeleteButtonProps) {
  return (
    <ConfirmDialog type="delete" countdown={countdown} content={content} onConfirm={onConfirm}>
      <AppButton danger disabled={!count}>
        {count ? `${$gettext('Delete')} (${count})` : $gettext('Delete')}
      </AppButton>
    </ConfirmDialog>
  )
}
