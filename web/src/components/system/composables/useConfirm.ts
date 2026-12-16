import type { DialogReactive } from 'naive-ui'
import type { VNodeChild } from 'vue'
import { useGettext } from 'vue3-gettext'

interface DeleteOptions {
  title?: string
  content: string
  countdown?: number
  positiveText?: string
  negativeText?: string
  onConfirm?: () => unknown
}

interface ActionOptions {
  type?: 'info' | 'warning' | 'success' | 'error'
  title: string
  content: string | (() => VNodeChild)
  positiveText?: string
  negativeText?: string
  onConfirm?: () => unknown
}

/** 命令式确认，onConfirm 的请求期间确认按钮保持加载态 */
export function useConfirm() {
  const { $gettext } = useGettext()

  // 请求期间禁止取消和关闭，失败时恢复原状供重试
  const runConfirm = async (dialog: DialogReactive | undefined, onConfirm?: () => unknown) => {
    if (!dialog || !onConfirm) return
    const { closable, closeOnEsc, negativeButtonProps } = dialog
    Object.assign(dialog, {
      loading: true,
      closable: false,
      closeOnEsc: false,
      negativeButtonProps: { ...negativeButtonProps, disabled: true },
    })
    try {
      await onConfirm()
    } finally {
      Object.assign(dialog, { loading: false, closable, closeOnEsc, negativeButtonProps })
    }
  }

  const confirmDelete = (opts: DeleteOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      const total = opts.countdown ?? 0
      let remain = total
      let timer: ReturnType<typeof setInterval> | null = null
      const positiveBase = opts.positiveText ?? $gettext('Delete')
      const dialog = window.$dialog?.warning({
        title: opts.title ?? $gettext('Confirm Deletion'),
        content: opts.content,
        positiveText: total > 0 ? `${positiveBase} (${remain}s)` : positiveBase,
        negativeText: opts.negativeText ?? $gettext('Cancel'),
        positiveButtonProps: { type: 'error', disabled: total > 0 },
        autoFocus: false,
        maskClosable: false,
        onPositiveClick: async () => {
          if (remain > 0) return false
          stop()
          await runConfirm(dialog, opts.onConfirm)
          resolve(true)
        },
        onNegativeClick: () => {
          stop()
          resolve(false)
        },
        onClose: () => {
          stop()
          resolve(false)
        },
        // Esc 关闭不经过上述回调，须在此 resolve
        onAfterLeave: () => {
          stop()
          resolve(false)
        },
      })
      const stop = () => {
        if (timer) {
          clearInterval(timer)
          timer = null
        }
      }
      if (total > 0 && dialog) {
        timer = setInterval(() => {
          remain -= 1
          dialog.positiveText = `${positiveBase}${remain > 0 ? ` (${remain}s)` : ''}`
          dialog.positiveButtonProps = { type: 'error', disabled: remain > 0 }
          if (remain <= 0) stop()
        }, 1000)
      }
    })
  }

  const confirmAction = (opts: ActionOptions): Promise<boolean> => {
    return new Promise((resolve) => {
      const fn = window.$dialog?.[opts.type ?? 'warning']
      if (!fn) {
        resolve(false)
        return
      }
      const dialog = fn({
        title: opts.title,
        content: opts.content,
        positiveText: opts.positiveText ?? $gettext('Confirm'),
        negativeText: opts.negativeText ?? $gettext('Cancel'),
        autoFocus: false,
        maskClosable: false,
        onPositiveClick: async () => {
          await runConfirm(dialog, opts.onConfirm)
          resolve(true)
        },
        onNegativeClick: () => resolve(false),
        onClose: () => resolve(false),
        onAfterLeave: () => resolve(false),
      })
    })
  }

  return { confirmDelete, confirmAction }
}
