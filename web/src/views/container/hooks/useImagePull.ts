import { useMemoizedFn } from 'ahooks'
import { useRef, useState } from 'react'

import ws from '@/api/ws'
import { useRetained } from '@/hooks/useRetained'
import { $gettext } from '@/utils/gettext'

interface PullState {
  pulling: boolean
  /** 各层最近一次的进度，键为层 ID */
  progress: Map<string, any>
  status: string
  error: string
}

const idle: PullState = { pulling: false, progress: new Map(), status: '', error: '' }

/** 单层的完成比例，下载占九成，其余为校验和解压 */
const layerRatio = ({ status, progressDetail }: any) => {
  if (['Pull complete', 'Already exists'].includes(status)) return 1
  if (['Verifying Checksum', 'Download complete', 'Extracting'].includes(status)) return 0.9
  return progressDetail?.total > 0 ? (0.9 * progressDetail.current) / progressDetail.total : 0
}

/** 前台拉取镜像，经 WebSocket 接收分层进度 */
export function useImagePull(onSuccess: () => void) {
  const [state, setState] = useState(idle)
  const controller = useRef<AbortController>(undefined)
  const handleSuccess = useMemoizedFn(onSuccess)

  const disconnect = () => controller.current?.abort()
  useRetained(() => disconnect)

  const reset = () => {
    disconnect()
    setState(idle)
  }

  const start = async (name: string, auth?: { username: string; password: string }) => {
    disconnect()
    controller.current = new AbortController()
    const { signal } = controller.current
    const finish = (result: Partial<PullState>) => {
      disconnect()
      setState((prev) => ({ ...prev, ...result, pulling: false }))
    }

    setState({ ...idle, pulling: true, status: $gettext('Connecting...') })
    let conn: WebSocket
    try {
      conn = await ws.imagePull(name, auth)
    } catch {
      if (!signal.aborted) finish({ error: $gettext('Failed to connect') })
      return
    }
    // 连接建立前已取消
    if (signal.aborted) return conn.close()

    setState((prev) => ({ ...prev, status: $gettext('Pulling image...') }))
    signal.addEventListener('abort', () => conn.close())
    conn.addEventListener(
      'message',
      (event) => {
        const data = JSON.parse(event.data)
        if (data.error) {
          finish({ error: data.error })
        } else if (data.complete) {
          finish({ status: $gettext('Pull completed') })
          handleSuccess()
        } else {
          setState((prev) => ({
            ...prev,
            status: data.status,
            progress: data.id ? new Map(prev.progress).set(data.id, data) : prev.progress,
          }))
        }
      },
      { signal },
    )
    // 完成或失败时已主动断开，走到这里都是意外中断
    conn.addEventListener('close', () => finish({ error: $gettext('Connection error') }), {
      signal,
    })
  }

  const layers = [...state.progress.values()].filter((layer) => layer.id.length === 12)
  const percentage =
    layers.length > 0
      ? Math.round(
          (layers.reduce((sum, layer) => sum + layerRatio(layer), 0) / layers.length) * 100,
        )
      : 0

  return { ...state, percentage, start, reset }
}
