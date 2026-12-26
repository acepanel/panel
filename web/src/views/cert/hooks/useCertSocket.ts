import { useRef } from 'react'

import { useRetained } from '@/hooks/useRetained'

/** 跟随签发、续签的 WebSocket 直到得出结果，失败或没有结果就断开时 reject */
export function useCertSocket() {
  const socket = useRef<WebSocket>(undefined)
  const disposed = useRef(false)

  // 标签页隐藏时保持连接
  useRetained(() => () => {
    disposed.current = true
    socket.current?.close()
  })

  return async (connecting: Promise<WebSocket>, onProgress: (msg: string) => void) => {
    const conn = await connecting
    socket.current = conn
    // 连接建立前弹窗已移除
    if (disposed.current) conn.close()
    await new Promise<void>((resolve, reject) => {
      conn.onclose = reject
      conn.onmessage = ({ data }) => {
        const { status, msg } = JSON.parse(data)
        if (status === 'progress') onProgress(msg)
        else if (status === 'error') reject(new Error(msg))
        else resolve()
      }
    })
  }
}
