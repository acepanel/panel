import { useEventListener } from 'ahooks'

import { hasOpenWindow } from '@/hooks/useWindowStack'
import { isOverlayOpen } from '@/utils/overlay'

const TEXT_FIELD = 'input:not([type=checkbox], [type=radio]), textarea'

/** 键为 event.key，假值表示当前不可用，留给浏览器处理 */
type Shortcuts = Record<string, false | ((event: KeyboardEvent) => unknown)>

/** 列表的快捷键，combos 须同时按住 Ctrl 或 Cmd，有弹层或正在输入时不响应 */
export function useShortcuts(keys: Shortcuts, combos: Shortcuts) {
  useEventListener('keydown', (event: KeyboardEvent) => {
    if (hasOpenWindow() || isOverlayOpen()) return
    const target = event.target as HTMLElement
    if (target.matches(TEXT_FIELD) || target.isContentEditable) return

    const handler =
      event.ctrlKey || event.metaKey ? combos[event.key.toLowerCase()] : keys[event.key]
    if (!handler) return
    event.preventDefault()
    handler(event)
  })
}
