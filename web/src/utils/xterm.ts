import '@xterm/xterm/css/xterm.css'
import { ClipboardAddon } from '@xterm/addon-clipboard'
import { FitAddon } from '@xterm/addon-fit'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { WebglAddon } from '@xterm/addon-webgl'
import { Terminal } from '@xterm/xterm'

import { scaled } from '@/design/scale'
import { $gettext } from '@/utils/gettext'
import { loadMonoFont } from '@/utils/monoFont'

interface XtermOptions {
  /** 初始字号，缺省与正文一致 */
  fontSize?: number
  /** Ctrl 加滚轮缩放后触发 */
  onFontSizeChange?: (size: number) => void
  convertEol?: boolean
  /** 启动或连接失败时 reason 为原因 */
  onClose?: (reason: string) => void
  onError?: () => void
}

export interface Xterm {
  term: Terminal
  fit: () => void
  setFontSize: (size: number) => void
  /** 释放终端并关闭 socket，可重复调用 */
  dispose: () => void
}

const MIN_FONT_SIZE = 10
const MAX_FONT_SIZE = 32

/** 在 el 中创建终端并接入已连接的 socket */
export function createXterm(el: HTMLElement, socket: WebSocket, options: XtermOptions = {}): Xterm {
  let disposed = false

  const term = new Terminal({
    allowProposedApi: true,
    lineHeight: 1.2,
    fontSize: options.fontSize ?? scaled(14),
    fontFamily: 'monospace',
    cursorBlink: true,
    cursorStyle: 'underline',
    tabStopWidth: 4,
    convertEol: options.convertEol ?? false,
    scrollOnEraseInDisplay: true,
    theme: {
      background: getComputedStyle(el).getPropertyValue('--color-bg-terminal').trim(),
      foreground: '#e6edf3',
    },
  })

  const fitAddon = new FitAddon()
  term.loadAddon(fitAddon)
  term.loadAddon(new ClipboardAddon())
  term.loadAddon(new WebLinksAddon())
  term.loadAddon(new Unicode11Addon())
  term.unicode.activeVersion = '11'
  term.open(el)

  const webglAddon = new WebglAddon()
  webglAddon.onContextLoss(() => webglAddon.dispose())
  try {
    term.loadAddon(webglAddon)
  } catch {
    // 浏览器没有 WebGL2 时使用默认渲染
    webglAddon.dispose()
  }

  // 隐藏时宽高为 0，按此适配会把终端缩到最小
  const fit = () => {
    if (!disposed && el.clientWidth && el.clientHeight) fitAddon.fit()
  }
  const setFontSize = (size: number) => {
    term.options.fontSize = size
    fit()
  }

  // socket 关闭后仍可能收到残留帧，终端此时已释放
  const write = (data: string | Uint8Array) => {
    if (!disposed) term.write(data)
  }
  const send = (data: string | Uint8Array<ArrayBuffer>) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(data)
  }

  socket.binaryType = 'arraybuffer'
  socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
    write(typeof data === 'string' ? data : new Uint8Array(data))
  }
  socket.onclose = ({ reason }) => {
    if (reason) write(`\r\n${reason}`)
    write(`\r\n${$gettext('Connection closed.')}`)
    options.onClose?.(reason)
  }
  socket.onerror = (event) => {
    console.error(event)
    write(`\r\n${$gettext('Connection error.')}`)
    socket.close()
    options.onError?.()
  }

  term.onData(send)
  term.onBinary((data) => send(Uint8Array.from(data, (char) => char.charCodeAt(0) & 255)))
  term.onResize(({ rows, cols }) => send(JSON.stringify({ resize: true, columns: cols, rows })))

  const onWheel = (event: WheelEvent) => {
    if (!event.ctrlKey) return
    event.preventDefault()
    const next = term.options.fontSize! + (event.deltaY > 0 ? -1 : 1)
    const size = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, next))
    setFontSize(size)
    options.onFontSizeChange?.(size)
  }
  el.addEventListener('wheel', onWheel, { passive: false })

  const observer = new ResizeObserver(fit)
  observer.observe(el)

  // 改动字体才会重新测量字符宽度，须等字体加载完
  void loadMonoFont().then(() => {
    if (disposed) return
    term.options.fontFamily = "'JetBrains Mono Variable', monospace"
    fit()
  })
  fit()
  term.focus()

  const dispose = () => {
    if (disposed) return
    disposed = true
    observer.disconnect()
    el.removeEventListener('wheel', onWheel)
    socket.close()
    term.dispose()
  }

  return { term, fit, setFontSize, dispose }
}
