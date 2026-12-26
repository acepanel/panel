export const defaultModel = () => ({
  name: '',
  type: 'tcp',
  enabled: true,
  local_ip: '127.0.0.1',
  local_port: null as number | null,
  remote_port: null as number | null,
  custom_domains: [] as string[],
  subdomain: '',
  http_user: '',
  http_password: '',
  route_by_http_user: '',
  locations: [] as string[],
  host_header_rewrite: '',
  request_headers: {} as Record<string, string>,
  response_headers: {} as Record<string, string>,
  multiplexer: 'httpconnect',
  secret_key: '',
  allow_users: [] as string[],
  transport: {
    use_encryption: false,
    use_compression: false,
    bandwidth_limit: '',
    bandwidth_limit_mode: '',
    proxy_protocol_version: '',
  },
  load_balancer: { group: '', group_key: '' },
  health_check: {
    type: '',
    timeout_seconds: null as number | null,
    max_failed: null as number | null,
    interval_seconds: null as number | null,
    path: '',
  },
  plugin: {
    type: '',
    unix_path: '',
    http_user: '',
    http_password: '',
    username: '',
    password: '',
    local_path: '',
    strip_prefix: '',
    local_addr: '',
    host_header_rewrite: '',
    crt_path: '',
    key_path: '',
  },
  metadatas: {} as Record<string, string>,
  annotations: {} as Record<string, string>,
})

export type ProxyModel = ReturnType<typeof defaultModel>
export type PluginField = Exclude<keyof ProxyModel['plugin'], 'type'>

export const pluginFields: Record<string, PluginField[]> = {
  unix_domain_socket: ['unix_path'],
  http_proxy: ['http_user', 'http_password'],
  socks5: ['username', 'password'],
  static_file: ['local_path', 'strip_prefix', 'http_user', 'http_password'],
  https2http: ['local_addr', 'host_header_rewrite', 'crt_path', 'key_path'],
  https2https: ['local_addr', 'host_header_rewrite', 'crt_path', 'key_path'],
  http2https: ['local_addr', 'host_header_rewrite'],
  http2http: ['local_addr', 'host_header_rewrite'],
  tls2raw: ['local_addr', 'crt_path', 'key_path'],
}

export const isPortForward = (type: string) => ['tcp', 'udp'].includes(type)
export const isVhost = (type: string) => ['http', 'https', 'tcpmux'].includes(type)
export const isHTTPAuth = (type: string) => ['http', 'tcpmux'].includes(type)
export const isSecret = (type: string) => ['stcp', 'sudp', 'xtcp'].includes(type)
export const canLoadBalance = (type: string) => ['tcp', 'http'].includes(type)

// 未设置的字段后端返回零值，需补齐默认值
export const fromProxy = (proxy: any): ProxyModel => {
  const base = defaultModel()
  const healthCheck = { ...base.health_check, ...proxy.health_check }
  return {
    ...base,
    ...proxy,
    enabled: proxy.enabled !== false,
    local_port: proxy.local_port || null,
    custom_domains: proxy.custom_domains ?? [],
    locations: proxy.locations ?? [],
    allow_users: proxy.allow_users ?? [],
    request_headers: proxy.request_headers?.set ?? {},
    response_headers: proxy.response_headers?.set ?? {},
    multiplexer: proxy.multiplexer || base.multiplexer,
    transport: { ...base.transport, ...proxy.transport },
    load_balancer: { ...base.load_balancer, ...proxy.load_balancer },
    health_check: {
      ...healthCheck,
      timeout_seconds: healthCheck.timeout_seconds || null,
      max_failed: healthCheck.max_failed || null,
      interval_seconds: healthCheck.interval_seconds || null,
    },
    plugin: { ...base.plugin, ...proxy.plugin },
    metadatas: proxy.metadatas ?? {},
    annotations: proxy.annotations ?? {},
  }
}

const isEmpty = (record: object) => Object.keys(record).length === 0

// 只提交当前类型用得上的字段，避免写出 frp 不认识的配置
export const toPayload = (model: ProxyModel) => {
  const { type, transport, plugin } = model
  const payload: Record<string, any> = { name: model.name, type, enabled: model.enabled }

  // 全为空时不提交，避免生成空的 TOML 子表
  if (Object.values(transport).some(Boolean)) payload.transport = transport
  if (!isEmpty(model.metadatas)) payload.metadatas = model.metadatas
  if (!isEmpty(model.annotations)) payload.annotations = model.annotations

  if (plugin.type) {
    const fields = pluginFields[plugin.type] ?? []
    payload.plugin = {
      type: plugin.type,
      ...Object.fromEntries(fields.map((field) => [field, plugin[field]])),
    }
  } else {
    payload.local_ip = model.local_ip
    payload.local_port = model.local_port ?? 0
  }

  if (isPortForward(type)) payload.remote_port = model.remote_port ?? 0
  if (isVhost(type)) {
    payload.custom_domains = model.custom_domains.filter(Boolean)
    payload.subdomain = model.subdomain
  }
  if (isHTTPAuth(type)) {
    payload.http_user = model.http_user
    payload.http_password = model.http_password
    payload.route_by_http_user = model.route_by_http_user
  }
  if (type === 'http') {
    payload.locations = model.locations.filter(Boolean)
    payload.host_header_rewrite = model.host_header_rewrite
    if (!isEmpty(model.request_headers)) payload.request_headers = { set: model.request_headers }
    if (!isEmpty(model.response_headers)) payload.response_headers = { set: model.response_headers }
  }
  if (type === 'tcpmux') payload.multiplexer = model.multiplexer
  if (isSecret(type)) {
    payload.secret_key = model.secret_key
    payload.allow_users = model.allow_users.filter(Boolean)
  }
  if (canLoadBalance(type) && model.load_balancer.group) payload.load_balancer = model.load_balancer
  if (model.health_check.type) payload.health_check = model.health_check

  return payload
}

/** 改过的高级设置，编辑时默认展开 */
export const usedPanels = (model: ProxyModel) =>
  [
    Object.values(model.transport).some(Boolean) && 'transport',
    Object.values(model.load_balancer).some(Boolean) && 'load-balancer',
    model.health_check.type && 'health-check',
    model.plugin.type && 'plugin',
    !(isEmpty(model.metadatas) && isEmpty(model.annotations)) && 'metadata',
  ].filter(Boolean) as string[]
