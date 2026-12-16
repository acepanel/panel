import { http } from '@/utils'

export default {
  status: (): any => http.Get('/apps/stalwart/status'),
  init: (hostname: string, domain: string): any =>
    http.Post('/apps/stalwart/init', { hostname, domain }),
  check: (): any => http.Get('/apps/stalwart/check'),
  // 管理员凭据
  admin: (): any => http.Get('/apps/stalwart/admin'),
  // 创建或同步反代站点
  proxy: (cert_id: number): any => http.Post('/apps/stalwart/proxy', { cert_id }),

  domains: (page: number, limit: number): any =>
    http.Get('/apps/stalwart/domains', { params: { page, limit } }),
  domainCreate: (name: string): any => http.Post('/apps/stalwart/domains', { name }),
  domainDelete: (id: string): any => http.Delete(`/apps/stalwart/domains/${id}`),
  domainCatchAll: (id: string, address: string): any =>
    http.Post(`/apps/stalwart/domains/${id}/catch_all`, { address }),
  domainDNS: (id: string): any => http.Get(`/apps/stalwart/domains/${id}/dns`),
  domainDNSPublish: (id: string, dns_id: number, records: string[]): any =>
    http.Post(`/apps/stalwart/domains/${id}/dns/publish`, { dns_id, records }),

  accounts: (page: number, limit: number, domain_id: string, keyword: string): any =>
    http.Get('/apps/stalwart/accounts', { params: { page, limit, domain_id, keyword } }),
  accountCreate: (data: any): any => http.Post('/apps/stalwart/accounts', data),
  accountUpdate: (id: string, data: any): any => http.Put(`/apps/stalwart/accounts/${id}`, data),
  accountPassword: (id: string, password: string): any =>
    http.Post(`/apps/stalwart/accounts/${id}/password`, { password }),
  accountDelete: (id: string): any => http.Delete(`/apps/stalwart/accounts/${id}`),

  queue: (page: number, limit: number, keyword: string): any =>
    http.Get('/apps/stalwart/queue', { params: { page, limit, keyword } }),
  queueRetry: (id: string): any => http.Post(`/apps/stalwart/queue/${id}/retry`, {}),
  queueDelete: (id: string): any => http.Delete(`/apps/stalwart/queue/${id}`),

  settings: (): any => http.Get('/apps/stalwart/settings'),
  saveHostname: (hostname: string): any =>
    http.Post('/apps/stalwart/settings/hostname', { hostname }),
  saveCert: (cert_id: number): any => http.Post('/apps/stalwart/settings/cert', { cert_id }),
  saveListeners: (data: any): any => http.Post('/apps/stalwart/settings/listeners', data),
  saveRelay: (data: any): any => http.Post('/apps/stalwart/settings/relay', data),
}
