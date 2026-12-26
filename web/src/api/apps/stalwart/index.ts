import { http } from '@/utils/http'

export default {
  status: (): any => http.get('/apps/stalwart/status'),
  init: (hostname: string, domain: string): any =>
    http.post('/apps/stalwart/init', { hostname, domain }),
  check: (): any => http.get('/apps/stalwart/check'),
  // 管理员凭据
  admin: (): any => http.get('/apps/stalwart/admin'),
  // 创建或同步反代站点
  proxy: (cert_id: number): any => http.post('/apps/stalwart/proxy', { cert_id }),

  domains: (page: number, limit: number): any =>
    http.get('/apps/stalwart/domains', { params: { page, limit } }),
  domainCreate: (name: string): any => http.post('/apps/stalwart/domains', { name }),
  domainDelete: (id: string): any => http.delete(`/apps/stalwart/domains/${id}`),
  domainCatchAll: (id: string, address: string): any =>
    http.post(`/apps/stalwart/domains/${id}/catch_all`, { address }),
  domainDNS: (id: string): any => http.get(`/apps/stalwart/domains/${id}/dns`),
  domainDNSPublish: (id: string, dns_id: number, records: string[]): any =>
    http.post(`/apps/stalwart/domains/${id}/dns/publish`, { dns_id, records }),

  accounts: (page: number, limit: number, domain_id: string, keyword: string): any =>
    http.get('/apps/stalwart/accounts', { params: { page, limit, domain_id, keyword } }),
  accountCreate: (data: any): any => http.post('/apps/stalwart/accounts', data),
  accountUpdate: (id: string, data: any): any => http.put(`/apps/stalwart/accounts/${id}`, data),
  accountPassword: (id: string, password: string): any =>
    http.post(`/apps/stalwart/accounts/${id}/password`, { password }),
  accountDelete: (id: string): any => http.delete(`/apps/stalwart/accounts/${id}`),

  queue: (page: number, limit: number, keyword: string): any =>
    http.get('/apps/stalwart/queue', { params: { page, limit, keyword } }),
  queueRetry: (id: string): any => http.post(`/apps/stalwart/queue/${id}/retry`, {}),
  queueDelete: (id: string): any => http.delete(`/apps/stalwart/queue/${id}`),

  settings: (): any => http.get('/apps/stalwart/settings'),
  saveHostname: (hostname: string): any =>
    http.post('/apps/stalwart/settings/hostname', { hostname }),
  saveCert: (cert_id: number): any => http.post('/apps/stalwart/settings/cert', { cert_id }),
  saveListeners: (data: any): any => http.post('/apps/stalwart/settings/listeners', data),
  saveRelay: (data: any): any => http.post('/apps/stalwart/settings/relay', data),
}
