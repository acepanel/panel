import { EnterOutlined } from '@ant-design/icons'
import { useLatest, useMemoizedFn } from 'ahooks'
import { Alert } from 'antd'
import {
  useEffect,
  useImperativeHandle,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type Ref,
} from 'react'

import ws from '@/api/ws'
import TerminalKeys from '@/components/common/TerminalKeys'
import AppButton from '@/components/system/AppButton'
import { useRetained } from '@/hooks/useRetained'
import { writeClipboard } from '@/utils/clipboard'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

import { LOCAL_HOST_ID } from './HostList'
import { createTerminalSession, type TerminalSession, type TerminalState } from './terminalSession'

export interface TerminalHandle {
  focus: () => void
}

interface TerminalPaneProps {
  hostId: number
  state: TerminalState
  onStateChange: (patch: Partial<TerminalState>) => void
  fontSize: number
  onFontSizeChange: (size: number) => void
  ref?: Ref<TerminalHandle>
}

/** 一个终端会话，标签页隐藏时保持连接，移除时断开 */
export default function TerminalPane({
  hostId,
  state,
  onStateChange,
  fontSize,
  onFontSizeChange,
  ref,
}: TerminalPaneProps) {
  const container = useRef<HTMLDivElement>(null)
  const session = useRef<TerminalSession>(undefined)
  const latestFontSize = useLatest(fontSize)
  const handleFontSizeChange = useMemoizedFn(onFontSizeChange)
  const handleStateChange = useMemoizedFn(onStateChange)

  const copySelection = () => {
    const selection = session.current?.term.getSelection()
    if (selection) void writeClipboard(selection)
  }

  useRetained(() => {
    const current = createTerminalSession(container.current!, {
      open: () => (hostId === LOCAL_HOST_ID ? ws.pty('bash') : ws.ssh(hostId)),
      fontSize: latestFontSize.current,
      onFontSizeChange: handleFontSizeChange,
      onStateChange: handleStateChange,
    })
    session.current = current
    // 右键用于粘贴，macOS 上不能先选中光标处的词
    current.term.options.rightClickSelectsWord = false
    current.term.onSelectionChange(copySelection)
    void current.connect()
    return current.dispose
  })

  useEffect(() => session.current?.setFontSize(fontSize), [fontSize])
  useImperativeHandle(ref, () => ({ focus: () => session.current?.term.focus() }), [])

  const handleRetry = () => {
    session.current?.term.focus()
    return session.current?.connect()
  }

  // 粘贴快捷键由浏览器原生处理，HTTP 访问时也可用
  const handleKeyDown = (event: KeyboardEvent) => {
    if (!event.ctrlKey || !event.shiftKey || event.key !== 'C') return
    event.preventDefault()
    copySelection()
  }

  const handleContextMenu = async (event: MouseEvent) => {
    event.preventDefault()
    if (!navigator.clipboard) {
      message.warning(
        $gettext('Clipboard is unavailable in non-HTTPS context, please use Ctrl+V to paste'),
      )
      return
    }
    // 用户可能拒绝读取剪贴板
    const text = await navigator.clipboard.readText().catch(() => '')
    if (text) session.current?.term.paste(text)
  }

  return (
    <div className="flex size-full flex-col">
      <div
        className="relative min-h-0 flex-1 p-3"
        onKeyDown={handleKeyDown}
        onContextMenu={handleContextMenu}
      >
        <div ref={container} className="size-full" />
        {state.status === 'connecting' && !state.reason && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center text-text-tertiary">
            {$gettext('Connecting...')}
          </div>
        )}
      </div>
      {state.reason && (
        <Alert
          banner
          type="error"
          className="shrink-0"
          title={state.reason}
          action={
            // 终端里按回车也会重连
            <AppButton
              size="small"
              icon={<EnterOutlined />}
              iconPlacement="end"
              loading={state.status === 'connecting'}
              onClick={handleRetry}
            >
              {$gettext('Retry')}
            </AppButton>
          }
        />
      )}
      <TerminalKeys getTerm={() => session.current?.term} />
    </div>
  )
}
