import type { ReactNode } from 'react'

import UnsavedActions from '@/components/common/UnsavedActions'
import { isThenable } from '@/utils/common'
import { modal } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

type Dialog = ReturnType<typeof modal.confirm>

interface ConfirmOptions {
  type?: 'info' | 'warning' | 'success'
  title: string
  content: ReactNode
  okText?: string
  cancelText?: string
  /** 返回的 Promise 结束前确认按钮保持加载且不能取消，失败时不关闭 */
  onConfirm?: () => unknown
}

const layout = {
  centered: true,
  // 缺省聚焦确认按钮，按回车会直接确认
  focusable: { autoFocusButton: 'cancel' },
} as const

/** 请求已发出后不能取消，失败才恢复 */
const lockWhile = (dialog: Dialog, onConfirm: ConfirmOptions['onConfirm']) => {
  const result = onConfirm?.()
  if (!isThenable(result)) return
  const setLocked = (locked: boolean) =>
    dialog.update({ keyboard: !locked, cancelButtonProps: { disabled: locked } })
  setLocked(true)
  return Promise.resolve(result).catch((error) => {
    setLocked(false)
    throw error
  })
}

/** 命令式确认，确认并执行成功时得到 true */
export async function confirmAction({
  type = 'warning',
  okText = $gettext('Confirm'),
  cancelText = $gettext('Cancel'),
  onConfirm,
  ...options
}: ConfirmOptions): Promise<boolean> {
  const dialog: Dialog = modal[type]({
    ...options,
    okText,
    cancelText,
    okCancel: true,
    ...layout,
    onOk: () => lockWhile(dialog, onConfirm),
  })
  return await dialog
}

interface ConfirmDeleteOptions extends Omit<ConfirmOptions, 'type' | 'title' | 'cancelText'> {
  title?: string
  /** 倒计时秒数，归零前不能确认 */
  countdown?: number
}

export async function confirmDelete({
  title = $gettext('Confirm Deletion'),
  countdown = 0,
  okText = $gettext('Delete'),
  onConfirm,
  ...options
}: ConfirmDeleteOptions): Promise<boolean> {
  let remain = countdown
  const okState = () => ({
    okText: remain > 0 ? `${okText} (${remain}s)` : okText,
    okButtonProps: { danger: true, disabled: remain > 0 },
  })
  const dialog: Dialog = modal.confirm({
    ...options,
    ...okState(),
    title,
    cancelText: $gettext('Cancel'),
    ...layout,
    onOk: () => lockWhile(dialog, onConfirm),
    afterClose: () => clearInterval(timer),
  })
  const timer = setInterval(() => {
    remain -= 1
    if (remain <= 0) clearInterval(timer)
    if (remain >= 0) dialog.update(okState())
  }, 1000)
  return await dialog
}

interface ConfirmDiscardOptions {
  content?: ReactNode
  /** 传入则可选择保存，返回 false 或失败时留在原处 */
  onSave?: () => Promise<unknown>
}

/** 询问如何处理未保存的修改，得到 save 或 discard 时可以关闭 */
export function confirmDiscard({
  onSave,
  content = onSave &&
    $gettext('You have unsaved changes. Do you want to save them before closing?'),
}: ConfirmDiscardOptions = {}): Promise<'save' | 'discard' | 'cancel'> {
  return new Promise((resolve) => {
    const close = (result: 'save' | 'discard' | 'cancel') => {
      resolve(result)
      dialog.destroy()
    }

    const handleSave = async () => {
      dialog.update({ keyboard: false })
      const saved = await onSave!().catch(() => false)
      close(saved === false ? 'cancel' : 'save')
    }

    const dialog = modal.warning({
      title: $gettext('Unsaved Changes'),
      content,
      ...layout,
      // 按 Esc 关闭视为返回
      afterClose: () => resolve('cancel'),
      footer: () => (
        <UnsavedActions
          onBack={() => close('cancel')}
          onDiscard={() => close('discard')}
          onSave={onSave && handleSave}
        />
      ),
    })
  })
}
