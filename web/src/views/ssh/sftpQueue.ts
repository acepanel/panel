import { createStore } from 'zustand/vanilla'

import ws from '@/api/ws'
import { dirname } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

export interface Transfer {
  id: string
  name: string
  srcId: number
  srcPath: string
  dstId: number
  dstPath: string
  status: 'waiting' | 'running' | 'success' | 'error' | 'cancelled'
  transferred: number
  /** 目录总量未知，由进度消息填充 */
  total: number
  /** 每秒字节数 */
  speed: number
  errorMsg: string
}

export type NewTransfer = Pick<
  Transfer,
  'id' | 'name' | 'srcId' | 'srcPath' | 'dstId' | 'dstPath' | 'total'
>

const pending = { status: 'waiting', transferred: 0, speed: 0, errorMsg: '' } as const

/** 传输队列，同时只传一项 */
export class SftpQueue {
  readonly store = createStore<{ transfers: Transfer[] }>(() => ({ transfers: [] }))

  private runningId?: string
  private socket?: WebSocket

  add(transfers: NewTransfer[]) {
    const added = transfers.map((item): Transfer => ({ ...item, ...pending }))
    this.store.setState((prev) => ({ transfers: [...prev.transfers, ...added] }))
    this.next()
  }

  /** 重新排队 */
  retry(ids: string[]) {
    this.store.setState((prev) => ({
      transfers: prev.transfers.map((item) =>
        ids.includes(item.id) ? { ...item, ...pending } : item,
      ),
    }))
    this.next()
  }

  cancel(id: string) {
    const result = { status: 'cancelled' } as const
    if (id === this.runningId) this.finish(id, result)
    else this.patch(id, result)
  }

  clearFinished() {
    this.store.setState((prev) => ({
      transfers: prev.transfers.filter(
        ({ status }) => status === 'waiting' || status === 'running',
      ),
    }))
  }

  dispose() {
    this.runningId = undefined
    this.socket?.close()
  }

  private patch(id: string, next: Partial<Transfer>) {
    this.store.setState((prev) => ({
      transfers: prev.transfers.map((item) => (item.id === id ? { ...item, ...next } : item)),
    }))
  }

  private next() {
    if (this.runningId) return
    const item = this.store.getState().transfers.find(({ status }) => status === 'waiting')
    if (item) void this.start(item)
  }

  private async start({ id, srcId, srcPath, dstId, dstPath }: Transfer) {
    this.runningId = id
    this.patch(id, { status: 'running' })
    let last = { time: performance.now(), transferred: 0 }
    try {
      const socket = await ws.sshTransfer({
        src_id: srcId,
        src_path: srcPath,
        dst_id: dstId,
        dst_path: dstPath,
      })
      // 连接建立前已取消或关闭
      if (this.runningId !== id) return socket.close()
      this.socket = socket
      socket.onmessage = ({ data }) => {
        const { status, msg, transferred, total } = JSON.parse(data)
        if (status === 'progress') {
          const time = performance.now()
          const speed = ((transferred - last.transferred) * 1000) / Math.max(1, time - last.time)
          last = { time, transferred }
          this.patch(id, { transferred, total, speed })
        } else if (status === 'success') {
          this.finish(id, { status })
          void queryClient.invalidateQueries({
            queryKey: ['ssh', 'listFiles', dstId, dirname(dstPath)],
          })
        } else if (status === 'error') {
          this.finish(id, { status, errorMsg: msg })
        }
      }
      socket.onclose = () =>
        this.finish(id, { status: 'error', errorMsg: $gettext('Connection closed') })
    } catch {
      this.finish(id, { status: 'error', errorMsg: $gettext('Failed to connect') })
    }
  }

  /** 结束正在传输的一项并开始下一项，已结束的忽略 */
  private finish(id: string, result: Partial<Transfer>) {
    if (this.runningId !== id) return
    this.runningId = undefined
    this.socket?.close()
    this.socket = undefined
    this.patch(id, result)
    this.next()
  }
}
