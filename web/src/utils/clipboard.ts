import { message } from './feedback'
import { $gettext } from './gettext'

/** 复制文本，不提示，失败时抛错 */
export async function writeClipboard(text: string) {
  if (navigator.clipboard) return await navigator.clipboard.writeText(text)

  // HTTP 访问时没有 clipboard，改用 execCommand，不移动焦点以免被弹窗抢回
  const holder = document.createElement('span')
  holder.textContent = '.'
  document.body.append(holder)
  window.getSelection()!.selectAllChildren(holder)

  const write = (e: ClipboardEvent) => {
    e.preventDefault()
    e.stopPropagation()
    e.clipboardData!.setData('text/plain', text)
  }
  document.addEventListener('copy', write, true)
  const copied = document.execCommand('copy')
  document.removeEventListener('copy', write, true)
  holder.remove()

  if (!copied) throw new Error('Copy failed')
}

/** 复制文本并提示结果 */
export async function copyText(text: string) {
  try {
    await writeClipboard(text)
    message.success($gettext('Copied successfully'))
  } catch {
    message.error($gettext('Copy failed'))
  }
}
