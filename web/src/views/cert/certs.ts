import cert from '@/api/panel/cert'

export const certListKey = ['cert', 'certs']
export const accountListKey = ['cert', 'accounts']
export const dnsListKey = ['cert', 'dns']

/** 账户、DNS 的新建和编辑弹窗 */
export interface CredentialModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 编辑时传入的列表行 */
  editItem?: any
  /** 新建后返回编号 */
  onCreated?: (id: number) => void
}

/** 标题带上证书的第一个域名 */
export const titleWithDomain = (title: string, row?: any) =>
  [title, row?.domains?.[0]].filter(Boolean).join(' - ')

/** 更新接口要求提交完整内容，在列表行上改动部分字段 */
export const updateCert = (row: any, patch: object): Promise<unknown> =>
  cert.certUpdate(row.id, {
    domains: row.domains,
    alias: row.alias,
    type: row.type,
    dns_id: row.dns_id || null,
    account_id: row.account_id || null,
    website_ids: row.website_ids ?? [],
    auto_renewal: row.auto_renewal,
    cert: row.cert,
    key: row.key,
    cert_path: row.cert_path,
    key_path: row.key_path,
    script: row.script,
    ...patch,
  })

const normalizeDomain = (domain: string) => {
  const value = domain.trim().toLowerCase().replace(/\.$/, '')
  const wildcard = value.startsWith('*.')
  const hostname = wildcard ? value.slice(2) : value

  try {
    const normalized = new URL(`http://${hostname}`).hostname
    return wildcard ? `*.${normalized}` : normalized
  } catch {
    return value
  }
}

/** 证书域名是否覆盖网站域名 */
export const isDomainCovered = (certDomain: string, websiteDomain: string) => {
  const pattern = normalizeDomain(certDomain)
  const domain = normalizeDomain(websiteDomain)
  if (pattern === domain) return true
  if (!pattern.startsWith('*.')) return false

  const suffix = pattern.slice(1)
  if (!domain.endsWith(suffix)) return false

  // 通配符只匹配一级子域名
  const prefix = domain.slice(0, -suffix.length)
  return prefix !== '' && !prefix.includes('.')
}
