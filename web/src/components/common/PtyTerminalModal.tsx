import { useMemoizedFn } from 'ahooks'
import { Badge, ConfigProvider, Flex } from 'antd'
import { useRef, useState } from 'react'

import ws from '@/api/ws'
import AppModal from '@/components/system/AppModal'
import { useAntdTheme } from '@/design'
import { useRetained } from '@/hooks/useRetained'
import { confirmAction } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import type { Xterm } from '@/utils/xterm'

import TerminalKeys from './TerminalKeys'

interface PtyTerminalModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title?: string
  command: string
  /** 缺省在本机终端执行 command */
  connect?: () => Promise<WebSocket>
  /** 标题下显示的命令，用于隐藏密码 */
  displayCommand?: string
  onComplete?: () => void
}

type Status = 'running' | 'ok' | 'error'

const badges = { running: 'processing', ok: 'success', error: 'error' } as const

export default function PtyTerminalModal({
  open,
  onOpenChange,
  title,
  command,
  connect,
  displayCommand = command,
  onComplete,
}: PtyTerminalModalProps) {
  const [status, setStatus] = useState<Status>('running')
  const darkTheme = useAntdTheme(true)

  const handleOpenChange = async () => {
    if (status === 'running' && !connect) {
      const confirmed = await confirmAction({
        title: $gettext('Confirm'),
        content: $gettext(
          'Command may still running. Closing the window will terminate the command. Are you sure?',
        ),
        okText: $gettext('Close'),
      })
      if (!confirmed) return
    }
    onOpenChange(false)
  }

  return (
    <AppModal
      open={open}
      onOpenChange={handleOpenChange}
      size="full"
      fill
      title={title || $gettext('Terminal')}
      keyboard={false}
    >
      <ConfigProvider theme={darkTheme}>
        <div className="dark flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-border-default bg-bg-terminal">
          <Flex gap="small" className="shrink-0 border-b border-border-default px-3 py-2">
            <Badge status={badges[status]} />
            <span className="truncate font-mono text-text-secondary">{displayCommand}</span>
          </Flex>
          <PtyTerminal
            key={command}
            command={command}
            connect={connect}
            onStatusChange={setStatus}
            onComplete={onComplete}
          />
        </div>
      </ConfigProvider>
    </AppModal>
  )
}

interface PtyTerminalProps extends Pick<
  PtyTerminalModalProps,
  'command' | 'connect' | 'onComplete'
> {
  onStatusChange: (status: Status) => void
}

function PtyTerminal({ command, connect, onStatusChange, onComplete }: PtyTerminalProps) {
  const container = useRef<HTMLDivElement>(null)
  const instance = useRef<Xterm>(undefined)

  const handleClose = useMemoizedFn((failed: boolean) => {
    onStatusChange(failed ? 'error' : 'ok')
    onComplete?.()
  })

  // 标签页隐藏时命令继续运行
  useRetained(() => {
    // 连接期间标签页可能已隐藏，那时 ref 为空
    const el = container.current!
    let disposed = false

    const start = async () => {
      onStatusChange('running')
      try {
        // 终端体积大，用到时才加载
        const { createXterm } = await import('@/utils/xterm')
        const socket = await (connect ? connect() : ws.pty(command))
        // 连接建立前已关闭
        if (disposed) return socket.close()
        let failed = false
        instance.current = createXterm(el, socket, {
          convertEol: !connect,
          onClose: (reason) => handleClose(failed || !!reason),
          onError: () => {
            failed = true
          },
        })
      } catch {
        onStatusChange('error')
        message.error($gettext('Failed to connect'))
      }
    }
    void start()

    return () => {
      disposed = true
      instance.current?.dispose()
    }
  })

  return (
    <>
      <div className="min-h-0 flex-1 p-3">
        <div ref={container} className="size-full" />
      </div>
      <TerminalKeys getTerm={() => instance.current?.term} />
    </>
  )
}
