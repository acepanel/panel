import type { QueryKey } from '@tanstack/react-query'

import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

interface PruneButtonProps {
  label: string
  /** 会删除哪些内容 */
  content: string
  countdown?: number
  disabled: boolean
  prune: () => Promise<unknown>
  /** 清理后要刷新的列表 */
  queryKey: QueryKey
}

/** 一次删除全部没在使用的资源 */
export default function PruneButton({
  label,
  content,
  countdown,
  disabled,
  prune,
  queryKey,
}: PruneButtonProps) {
  const handlePrune = async () => {
    await prune()
    void queryClient.invalidateQueries({ queryKey })
    message.success($gettext('Cleanup successful'))
  }

  return (
    <ConfirmDialog
      type="danger"
      countdown={countdown}
      content={content}
      okText={label}
      onConfirm={handlePrune}
    >
      <AppButton disabled={disabled}>{label}</AppButton>
    </ConfirmDialog>
  )
}
