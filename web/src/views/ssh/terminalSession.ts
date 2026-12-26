import type { Terminal } from '@xterm/xterm'

import { $gettext } from '@/utils/gettext'
import { createXterm } from '@/utils/xterm'

export interface TerminalState {
  /** 主机有回应才算 connected */
  status: 'connecting' | 'connected' | 'closed'
  /** 往返延迟，毫秒 */
  latency?: number
  /** 断开原因，重新连上后清除 */
  reason?: string
}

interface TerminalSessionOptions {
  open: () => Promise<WebSocket>
  fontSize: number
  onFontSizeChange: (size: number) => void
  onStateChange: (patch: Partial<TerminalState>) => void
}

export interface TerminalSession {
  term: Terminal
  setFontSize: (size: number) => void
  /** 建立连接，断开后可再次调用，终端内容保留 */
  connect: () => Promise<void>
  dispose: () => void
}

type Data = string | Uint8Array<ArrayBuffer>

/** createXterm 只接受一个 socket，由它转接到当前的连接 */
class RenewableSocket {
  onmessage?: (event: MessageEvent<string | ArrayBuffer>) => void
  private current?: WebSocket

  get readyState() {
    return this.current?.readyState
  }

  renew(socket: WebSocket) {
    socket.binaryType = 'arraybuffer'
    this.current = socket
  }

  send(data: Data) {
    this.current?.send(data)
  }

  close() {
    this.current?.close()
  }
}

const isPong = (data: unknown) => {
  if (typeof data !== 'string') return false
  try {
    return !!JSON.parse(data).pong
  } catch {
    return false
  }
}

/** 断线时可能停在 vim 这类全屏程序里，切回主屏并还原鼠标、光标等模式 */
const restoreScreen = (term: Terminal) => {
  if (term.buffer.active.type === 'alternate') term.write('\x1b[?1049l')
  term.write('\x1b[?1000l\x1b[!p\r\n')
}

export function createTerminalSession(
  el: HTMLElement,
  { open, fontSize, onFontSizeChange, onStateChange }: TerminalSessionOptions,
): TerminalSession {
  const link = new RenewableSocket()
  const { term, setFontSize, dispose } = createXterm(el, link as unknown as WebSocket, {
    fontSize,
    onFontSizeChange,
  })
  let disposed = false
  let status: TerminalState['status'] = 'closed'
  let connected = false

  const update = (next: TerminalState) => {
    status = next.status
    onStateChange(next)
  }

  const listen = (socket: WebSocket) => {
    let pingedAt = 0
    let timer: ReturnType<typeof setInterval> | undefined

    const ping = () => {
      pingedAt = performance.now()
      socket.send(JSON.stringify({ ping: true }))
    }

    const handleReady = () => {
      if (connected) restoreScreen(term)
      connected = true
      update({ status: 'connected', reason: undefined, latency: undefined })
      ping()
      timer = setInterval(ping, 3000)
    }

    socket.onmessage = (event) => {
      const pong = isPong(event.data)
      if (pong && pingedAt) onStateChange({ latency: Math.round(performance.now() - pingedAt) })
      if (status === 'connecting') handleReady()
      if (!pong) link.onmessage?.(event)
    }
    socket.onclose = ({ reason }) => {
      clearInterval(timer)
      const title =
        status === 'connected' ? $gettext('Connection closed') : $gettext('Failed to connect')
      update({ status: 'closed', reason: reason ? `${title}: ${reason}` : title })
    }

    socket.send(JSON.stringify({ resize: true, columns: term.cols, rows: term.rows }))
    // 主机连上后才会回应
    socket.send(JSON.stringify({ ping: true }))
  }

  const connect = async () => {
    if (status !== 'closed') return
    update({ status: 'connecting' })
    try {
      const socket = await open()
      // 连接建立前已关闭
      if (disposed) return socket.close()
      link.renew(socket)
      listen(socket)
    } catch {
      update({ status: 'closed', reason: $gettext('Failed to connect') })
    }
  }

  term.onData((data) => {
    if (data === '\r') void connect()
  })

  return {
    term,
    setFontSize,
    connect,
    dispose: () => {
      disposed = true
      dispose()
    },
  }
}
