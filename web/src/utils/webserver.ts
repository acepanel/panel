export const WEBSERVER_SLUGS = 'nginx,openresty,apache,openlitespeed,caddy'

// 站点相关页面按 Web 服务器差异化展示的能力
export interface WebServerFeatures {
  quic: boolean
  ipv6Listen: boolean
  ocsp: boolean
  tlsVersions: string[]
  resolver: boolean // 上游与代理的 DNS 解析器
  matchType: boolean // 代理匹配类型
  proxySNI: boolean
  proxyCache: boolean | 'ttl' // 'ttl' 为只能设有效期
  proxyReplaces: boolean // 代理响应内容替换
  proxyHTTPVersions: string[] // 空则不显示
  proxyBodySize: boolean
  proxyTimeouts: string[] // 可选 connect、read、send，空则不显示
  proxyRetry: string[] // 可选 conditions、tries、timeout，空则不显示
  proxySSLVerify: boolean
  proxySSLVerifyDepth: boolean
  proxyResponseHeaders: boolean
  proxyAccessControl: boolean // 代理 IP 访问控制
  proxyHeaderVars: boolean // 代理请求头的值里能用变量
  upstreamRequestRewrite: boolean // 代理到上游时能改 Host 与请求头
  upstreamTuning: boolean // 代理到上游时能按规则设超时与缓冲
  redirect404Options: boolean // 404 重定向的状态码与保留 URI
  htaccess: boolean // 伪静态写在运行目录的 .htaccess
  stat: boolean // 访问统计
  defaultSite: boolean
  errorLog: boolean // 站点级错误日志
  rateLimit: boolean // 限速
  rateLimitConn: boolean // 并发连接数限制
  realIP: boolean
  realIPRecursive: boolean
  lsCache: boolean // LiteSpeed 页面缓存
  upstreamAlgos: string[] // 取 nginx 写法，空字符串为默认轮询
  upstreamKeepalive: boolean
  upstreamOptions: 'all' | 'weight' | 'none' // 上游服务器附加参数，weight 为仅支持权重
  lang: string // 配置文件语法高亮
}

const allTLSVersions = ['TLSv1', 'TLSv1.1', 'TLSv1.2', 'TLSv1.3']

const features: Record<string, WebServerFeatures> = {
  nginx: {
    quic: true,
    ipv6Listen: true,
    ocsp: true,
    tlsVersions: allTLSVersions,
    resolver: true,
    matchType: true,
    proxySNI: true,
    proxyCache: true,
    proxyReplaces: true,
    proxyHTTPVersions: ['1.0', '1.1', '2'],
    proxyBodySize: true,
    proxyTimeouts: ['connect', 'read', 'send'],
    proxyRetry: ['conditions', 'tries', 'timeout'],
    proxySSLVerify: true,
    proxySSLVerifyDepth: true,
    proxyResponseHeaders: true,
    proxyAccessControl: true,
    proxyHeaderVars: true,
    upstreamRequestRewrite: true,
    upstreamTuning: true,
    redirect404Options: true,
    htaccess: false,
    stat: true,
    defaultSite: true,
    errorLog: true,
    rateLimit: true,
    rateLimitConn: true,
    realIP: true,
    realIPRecursive: true,
    lsCache: false,
    upstreamAlgos: ['', 'least_conn', 'ip_hash', 'random'],
    upstreamKeepalive: true,
    upstreamOptions: 'all',
    lang: 'nginx',
  },
  apache: {
    quic: false,
    ipv6Listen: false,
    ocsp: true,
    tlsVersions: allTLSVersions,
    resolver: false,
    matchType: true,
    proxySNI: false,
    proxyCache: 'ttl',
    proxyReplaces: true,
    proxyHTTPVersions: [],
    proxyBodySize: true,
    proxyTimeouts: ['connect', 'read'],
    proxyRetry: [],
    proxySSLVerify: true,
    proxySSLVerifyDepth: true,
    proxyResponseHeaders: true,
    proxyAccessControl: true,
    proxyHeaderVars: true,
    upstreamRequestRewrite: true,
    upstreamTuning: false,
    redirect404Options: true,
    htaccess: true,
    stat: false,
    defaultSite: false,
    errorLog: true,
    rateLimit: true,
    rateLimitConn: false,
    realIP: true,
    realIPRecursive: false,
    lsCache: false,
    upstreamAlgos: ['', 'least_conn'],
    upstreamKeepalive: false,
    upstreamOptions: 'all',
    lang: 'apacheconf',
  },
  openlitespeed: {
    quic: true,
    ipv6Listen: true,
    ocsp: true,
    tlsVersions: allTLSVersions,
    resolver: false,
    matchType: true,
    proxySNI: false,
    proxyCache: false,
    proxyReplaces: false,
    proxyHTTPVersions: [],
    proxyBodySize: false,
    proxyTimeouts: [],
    proxyRetry: [],
    proxySSLVerify: false,
    proxySSLVerifyDepth: false,
    proxyResponseHeaders: true,
    proxyAccessControl: true,
    proxyHeaderVars: false,
    upstreamRequestRewrite: false,
    upstreamTuning: false,
    redirect404Options: false,
    htaccess: true,
    stat: false,
    defaultSite: false,
    errorLog: true,
    rateLimit: false,
    rateLimitConn: false,
    realIP: false,
    realIPRecursive: false,
    lsCache: true,
    upstreamAlgos: [''],
    upstreamKeepalive: false,
    upstreamOptions: 'none',
    lang: 'plaintext',
  },
  caddy: {
    quic: false,
    ipv6Listen: false,
    ocsp: false,
    tlsVersions: ['TLSv1.2', 'TLSv1.3'],
    resolver: false,
    matchType: true,
    proxySNI: true,
    proxyCache: false,
    proxyReplaces: true,
    proxyHTTPVersions: ['1.1', '2'],
    proxyBodySize: true,
    proxyTimeouts: ['connect', 'read'],
    proxyRetry: ['tries', 'timeout'],
    proxySSLVerify: true,
    proxySSLVerifyDepth: false,
    proxyResponseHeaders: true,
    proxyAccessControl: true,
    proxyHeaderVars: true,
    upstreamRequestRewrite: true,
    upstreamTuning: true,
    redirect404Options: true,
    htaccess: false,
    stat: true,
    defaultSite: true,
    errorLog: false,
    rateLimit: false,
    rateLimitConn: false,
    realIP: false,
    realIPRecursive: false,
    lsCache: false,
    upstreamAlgos: ['', 'least_conn', 'ip_hash', 'random'],
    upstreamKeepalive: false,
    upstreamOptions: 'weight',
    lang: 'plaintext',
  },
}

const unknown: WebServerFeatures = {
  quic: false,
  ipv6Listen: false,
  ocsp: false,
  tlsVersions: allTLSVersions,
  resolver: false,
  matchType: false,
  proxySNI: false,
  proxyCache: false,
  proxyReplaces: false,
  proxyHTTPVersions: [],
  proxyBodySize: false,
  proxyTimeouts: [],
  proxyRetry: [],
  proxySSLVerify: false,
  proxySSLVerifyDepth: false,
  proxyResponseHeaders: false,
  proxyAccessControl: false,
  proxyHeaderVars: false,
  upstreamRequestRewrite: false,
  upstreamTuning: false,
  redirect404Options: false,
  htaccess: false,
  stat: false,
  defaultSite: false,
  errorLog: true,
  rateLimit: false,
  rateLimitConn: false,
  realIP: false,
  realIPRecursive: false,
  lsCache: false,
  upstreamAlgos: [''],
  upstreamKeepalive: false,
  upstreamOptions: 'none',
  lang: 'plaintext',
}

// 未知类型全部降级
export function webserverFeatures(webserver: string): WebServerFeatures {
  return features[webserver] ?? unknown
}
