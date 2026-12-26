import type { ListEditor } from '@/hooks/useListEditor'
import { SECOND } from '@/utils/common'
import type { WebServerFeatures } from '@/utils/webserver'

let counter = 0

/** 列表项的渲染 key，只在前端使用 */
export const generateId = () => `_${Date.now()}_${++counter}`

type KeyValue = Record<string, string>

export interface Listen {
  address: string
  args: string[]
}

export interface Upstream {
  _id: string
  name: string
  /** 地址到附加参数 */
  servers: KeyValue | null
  algo: string
  keepalive: number
  resolver: string[] | null
  /** 纳秒 */
  resolver_timeout: number
}

/** 可空的子块为 null 时表示关闭，时长单位为纳秒 */
export interface ProxyRule {
  _id: string
  location: string
  pass: string
  host: string
  sni: string
  cache: {
    valid: KeyValue
    no_cache_conditions: string[] | null
    use_stale: string[] | null
    background_update: boolean
    lock: boolean
    min_uses: number
    methods: string[] | null
    key: string
  } | null
  buffering: boolean
  resolver: string[] | null
  resolver_timeout: number
  headers: KeyValue | null
  replaces: KeyValue | null
  http_version: string
  timeout: { connect: number; read: number; send: number } | null
  retry: { conditions: string[] | null; tries: number; timeout: number } | null
  client_max_body_size: number
  ssl_backend: { verify: boolean; trusted_certificate: string; verify_depth: number } | null
  response_headers: { hide: string[] | null; add: KeyValue | null } | null
  access_control: { allow: string[] | null; deny: string[] | null } | null
  custom: string
}

export interface Redirect {
  _id: string
  type: string
  from: string
  to: string
  keep_uri: boolean
  status_code: number
}

export interface CustomConfig {
  _id: string
  name: string
  scope: string
  content: string
}

export interface BasicAuth {
  _id: string
  /** site 为整站，dir 为指定目录 */
  _scope: string
  path: string
  users: KeyValue | null
}

export interface WebsiteSetting {
  id: number
  name: string
  type: string
  listens: Listen[]
  domains: string[]
  path: string
  root: string
  index: string[] | null
  ssl: boolean
  ssl_cert: string
  ssl_key: string
  hsts: boolean
  ocsp: boolean
  http_redirect: boolean
  ssl_protocols: string[] | null
  ssl_not_before: string
  ssl_not_after: string
  ssl_dns_names: string[] | null
  ssl_issuer: string
  access_log: string
  error_log: string
  stat_enabled: boolean
  lscache: boolean
  rate_limit: { per_server: number; per_ip: number; rate: number } | null
  php: number
  rewrite: string
  open_basedir: boolean
  upstreams: Upstream[]
  proxies: ProxyRule[]
  redirects: Redirect[]
  real_ip: { from: string[] | null; header: string; recursive: boolean } | null
  basic_auth: BasicAuth[]
  custom_configs: CustomConfig[]
  [key: string]: unknown
}

export interface TabProps {
  setting: WebsiteSetting
  patch: (next: Partial<WebsiteSetting>) => void
  features: WebServerFeatures
}

/** RuleList 中一项的表单 */
export interface RuleProps<T> {
  value: T
  editor: ListEditor<T>
  features: WebServerFeatures
}

/** 重新读取时传入 prev，按位置沿用标识，保存后不丢展开状态和焦点 */
const withIds = (items: any[] | null, prev: { _id: string }[] = []) =>
  (items ?? []).map((item, index) => ({ ...item, _id: prev[index]?._id ?? generateId() }))

export const toDraft = (data: any, prev?: WebsiteSetting): WebsiteSetting => ({
  ...data,
  upstreams: withIds(data.upstreams, prev?.upstreams),
  proxies: withIds(data.proxies, prev?.proxies),
  redirects: withIds(data.redirects, prev?.redirects),
  custom_configs: withIds(
    data.custom_configs,
    // 后端按范围分组返回，本网站的在前
    prev?.custom_configs.toSorted((a, b) => b.scope.localeCompare(a.scope)),
  ),
  basic_auth: withIds(data.basic_auth, prev?.basic_auth).map((rule) => ({
    ...rule,
    _scope: !rule.path || rule.path === '/' ? 'site' : 'dir',
  })),
})

export const isServersMissing = ({ servers }: Upstream) =>
  !Object.keys(servers ?? {}).some((address) => address.trim())

export const isAuthPathMissing = (rule: BasicAuth) => rule._scope === 'dir' && !rule.path.trim()

export const toggleArg = (listen: Listen, arg: string, checked: boolean): Listen => ({
  ...listen,
  args: checked ? [...listen.args, arg] : listen.args.filter((item) => item !== arg),
})

// 443 监听随 HTTPS 开关增减
const syncListens = ({ ssl, listens }: WebsiteSetting, features: WebServerFeatures): Listen[] => {
  if (!ssl) {
    return listens.filter(
      ({ address, args }) =>
        address !== '443' &&
        !address.endsWith(':443') &&
        !args.includes('ssl') &&
        !args.includes('quic'),
    )
  }
  if (listens.some(({ args }) => args.includes('ssl'))) return listens

  const args = features.quic ? ['ssl', 'quic'] : ['ssl']
  const ipv6 = listens.some(({ address }) => address.startsWith('[::]'))
  return [...listens, ...(ipv6 ? [{ address: '[::]:443', args }] : []), { address: '443', args }]
}

export const toPayload = (
  setting: WebsiteSetting,
  features: WebServerFeatures,
): WebsiteSetting => ({
  ...setting,
  domains: setting.domains.filter(Boolean),
  listens: syncListens(setting, features).filter(({ address }) => address),
  real_ip: setting.real_ip && {
    ...setting.real_ip,
    from: (setting.real_ip.from ?? []).map((ip) => ip.trim()).filter(Boolean),
  },
})

// Go time.Duration 在 JSON 中以纳秒表示
const RESOLVER_TIMEOUT = 5 * SECOND

export const newUpstream = (
  { name, upstreams }: WebsiteSetting,
  features: WebServerFeatures,
): Upstream => ({
  _id: generateId(),
  name: `${name.replace(/-/g, '_')}_upstream_${upstreams.length + 1}`,
  servers: {},
  algo: '',
  keepalive: features.upstreamKeepalive ? 32 : 0,
  resolver: [],
  resolver_timeout: RESOLVER_TIMEOUT,
})

export const newProxy = (): ProxyRule => ({
  _id: generateId(),
  location: '^~ /',
  pass: 'http://127.0.0.1:8080',
  host: '$host',
  sni: '',
  cache: null,
  buffering: true,
  resolver: [],
  resolver_timeout: RESOLVER_TIMEOUT,
  headers: {},
  replaces: {},
  http_version: '1.1',
  timeout: null,
  retry: null,
  client_max_body_size: 0,
  ssl_backend: null,
  response_headers: null,
  access_control: null,
  custom: '',
})

export const newRedirect = (): Redirect => ({
  _id: generateId(),
  type: 'url',
  from: '/',
  to: '/new',
  keep_uri: true,
  status_code: 308,
})

export const newCustomConfig = (index: number): CustomConfig => ({
  _id: generateId(),
  name: `custom_${index}`,
  scope: 'site',
  content: '',
})
