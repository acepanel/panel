const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws'
const base = `${protocol}://${window.location.host}/api/ws`

// 连接打开后先发送 firstMessage
const connect = (path: string, firstMessage?: string): Promise<WebSocket> =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(base + path)
    ws.onopen = () => {
      if (firstMessage !== undefined) ws.send(firstMessage)
      resolve(ws)
    }
    ws.onerror = (e) => reject(e)
  })

export default {
  pty: (command: string): Promise<WebSocket> => connect('/pty', command),
  // offset 为首屏锚点的字节位置
  follow: (params: {
    path?: string
    service?: string
    container?: string
    offset?: number
  }): Promise<WebSocket> => {
    const qs = new URLSearchParams()
    if (params.path) qs.set('path', params.path)
    if (params.service) qs.set('service', params.service)
    if (params.container) qs.set('container', params.container)
    if (params.offset) qs.set('offset', String(params.offset))
    return connect(`/follow?${qs.toString()}`)
  },
  ssh: (id: number): Promise<WebSocket> => connect(`/ssh?id=${id}`),
  // id 为 0 表示面板本机
  sshTransfer: (params: {
    src_id: number
    src_path: string
    dst_id: number
    dst_path: string
  }): Promise<WebSocket> => connect('/ssh/transfer', JSON.stringify(params)),
  // 容器终端
  container: (id: string): Promise<WebSocket> => connect(`/container/${id}`),
  imagePull: (name: string, auth?: { username: string; password: string }): Promise<WebSocket> =>
    connect(
      '/container/image/pull',
      JSON.stringify({
        name,
        auth: !!auth,
        username: auth?.username,
        password: auth?.password,
      }),
    ),
  migrationProgress: (): Promise<WebSocket> => connect('/migration/progress'),
  certObtain: (id: number): Promise<WebSocket> => connect('/cert/obtain', JSON.stringify({ id })),
  certRenew: (id: number): Promise<WebSocket> => connect('/cert/renew', JSON.stringify({ id })),
  panelUpdate: (): Promise<WebSocket> => connect('/panel/update'),
}
