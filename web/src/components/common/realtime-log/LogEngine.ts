import Anser from 'anser'
import { createStore } from 'zustand/vanilla'

import file from '@/api/panel/file'
import ws from '@/api/ws'
import { muteAlert } from '@/utils/http'

import { normalizeLine } from './ansi'

export interface LogSource {
  path?: string
  service?: string
  container?: string
}

export interface LogLine {
  /** 连续递增，首屏及更早的行为负数，之后的新行从 0 开始 */
  id: number
  /** 含颜色序列的内容 */
  ansi: string
  text: string
}

interface LogState {
  lines: LogLine[]
  /** 下一条新行的 id */
  nextId: number
  status: 'connecting' | 'connected' | 'error' | 'ended'
  loading: boolean
  loadingOlder: boolean
  /** 翻过历史，首屏不足一页时不算 */
  loadedOlder: boolean
  hasMore: boolean
  /** 首屏加载失败的原因 */
  error: string
  /** 实时跟踪连不上，重连成功前一直为 true */
  disconnected: boolean
  /** 后端结束跟踪的原因，正常结束时为空 */
  endReason: string
}

const MAX_LINES = 5000
const PAGE_SIZE = 100
const FLUSH_INTERVAL = 16
const RECONNECT_DELAY = 3000

const parseLines = (raws: string[], firstId: number): LogLine[] =>
  raws.map((raw, i) => {
    const ansi = normalizeLine(raw)
    return { id: firstId + i, ansi, text: Anser.ansiToText(ansi) }
  })

/** 日志的首屏、翻页与实时跟踪 */
export class LogEngine {
  readonly store = createStore<LogState>(() => ({
    lines: [],
    nextId: 0,
    status: 'connecting',
    loading: true,
    loadingOlder: false,
    loadedOlder: false,
    hasMore: false,
    error: '',
    disconnected: false,
    endReason: '',
  }))

  private readonly source: LogSource
  // 首屏时的文件大小，翻页与实时跟踪都以它为界
  private anchorSize = 0
  private cursor = ''
  private incoming: string[] = []
  private socket?: WebSocket
  private flushTimer?: ReturnType<typeof setTimeout>
  private reconnectTimer?: ReturnType<typeof setTimeout>
  private stopped = false

  constructor(source: LogSource) {
    this.source = source
  }

  /** 返回停止函数，停止后不可再启动 */
  start() {
    void this.loadInitial()
    return () => {
      this.stopped = true
      clearTimeout(this.flushTimer)
      clearTimeout(this.reconnectTimer)
      this.socket?.close()
    }
  }

  /** 不等定时重连，立即重试 */
  retry() {
    clearTimeout(this.reconnectTimer)
    if (this.store.getState().error) void this.loadInitial()
    else void this.follow()
  }

  async loadOlder() {
    const { lines, hasMore, loadingOlder } = this.store.getState()
    if (!hasMore || loadingOlder || lines.length >= MAX_LINES) return
    const firstId = lines[0]!.id
    this.store.setState({ loadingOlder: true, loadedOlder: true })
    try {
      const data = await this.tail(this.olderPosition(lines))
      const current = this.store.getState().lines
      // 请求期间首行已被裁掉，取回的行不再相邻
      if (current[0]!.id !== firstId) return
      const older: string[] = data.lines ?? []
      this.cursor = data.next_cursor ?? ''
      this.store.setState({
        lines: [...parseLines(older, firstId - older.length), ...current],
        hasMore: data.has_more,
      })
    } finally {
      this.store.setState({ loadingOlder: false })
    }
  }

  private tail(position: { offset?: number; size?: number; cursor?: string }) {
    return file.tail({ ...this.source, limit: PAGE_SIZE, ...position })
  }

  private olderPosition(lines: LogLine[]) {
    if (this.source.service) return { cursor: this.cursor }
    // 容器没有字节锚点，偏移从当前末尾算起
    if (this.source.container) return { offset: lines.length }
    return { offset: -lines[0]!.id, size: this.anchorSize }
  }

  private async loadInitial() {
    this.store.setState({ loading: true })
    try {
      const data = await muteAlert(() => this.tail(this.source.service ? {} : { offset: 0 }))
      if (this.stopped) return
      const lines: string[] = data.lines ?? []
      this.anchorSize = data.size
      this.cursor = data.next_cursor ?? ''
      this.store.setState({
        lines: parseLines(lines, -lines.length),
        hasMore: data.has_more,
        loading: false,
        error: '',
      })
      void this.follow(this.anchorSize)
    } catch (error) {
      this.store.setState({ error: (error as Error).message, status: 'error' })
    } finally {
      this.store.setState({ loading: false })
    }
  }

  // 只有首次连接带 offset，重连从新增处开始，以免重放
  private async follow(offset?: number) {
    this.store.setState({ status: 'connecting' })
    try {
      const socket = await ws.follow({ ...this.source, offset })
      if (this.stopped) return socket.close()
      this.socket = socket
      socket.binaryType = 'arraybuffer'
      const decoder = new TextDecoder()
      let rest = ''
      socket.onmessage = ({ data }: MessageEvent<string | ArrayBuffer>) => {
        const text = typeof data === 'string' ? data : decoder.decode(data, { stream: true })
        const lines = (rest + text).split('\n')
        rest = lines.pop()!
        this.receive(lines)
      }
      socket.onclose = ({ code, reason }) => {
        if (this.stopped) return
        // 后端正常关闭说明已没有新日志，断线才重连
        if (code !== 1000) return this.reconnect('connecting')
        if (rest) this.receive([rest])
        this.store.setState({ status: 'ended', endReason: reason })
      }
      this.store.setState({ status: 'connected', disconnected: false })
    } catch {
      this.store.setState({ disconnected: true })
      this.reconnect('error')
    }
  }

  private reconnect(status: LogState['status']) {
    if (this.stopped) return
    this.store.setState({ status })
    this.reconnectTimer = setTimeout(() => void this.follow(), RECONNECT_DELAY)
  }

  // 攒批提交，避免高频消息逐条渲染
  private receive(lines: string[]) {
    if (!lines.length) return
    this.incoming.push(...lines)
    this.flushTimer ??= setTimeout(() => this.flush(), FLUSH_INTERVAL)
  }

  private flush() {
    const { incoming } = this
    this.incoming = []
    this.flushTimer = undefined
    const { lines, nextId } = this.store.getState()
    // 先裁剪再解析
    const batch = incoming.slice(-MAX_LINES)
    const skipped = incoming.length - batch.length
    this.store.setState({
      lines: [...lines, ...parseLines(batch, nextId + skipped)].slice(-MAX_LINES),
      nextId: nextId + incoming.length,
    })
  }
}
