import { http } from '@/utils/http'

export default {
  caProviders: (): any => http.get('/cert/ca_providers'),
  dnsProviders: (): any => http.get('/cert/dns_providers'),
  algorithms: (): any => http.get('/cert/algorithms'),
  accounts: (page: number, limit: number): any =>
    http.get('/cert/account', { params: { page, limit } }),
  accountCreate: (data: any): any => http.post('/cert/account', data),
  accountUpdate: (id: number, data: any): any => http.put(`/cert/account/${id}`, data),
  accountDelete: (id: number): any => http.delete(`/cert/account/${id}`),
  dns: (page: number, limit: number): any => http.get('/cert/dns', { params: { page, limit } }),
  dnsCreate: (data: any): any => http.post('/cert/dns', data),
  dnsUpdate: (id: number, data: any): any => http.put(`/cert/dns/${id}`, data),
  dnsDelete: (id: number): any => http.delete(`/cert/dns/${id}`),
  certs: (page: number, limit: number): any => http.get('/cert/cert', { params: { page, limit } }),
  certUpload: (data: any): any => http.post('/cert/cert/upload', data),
  certCreate: (data: any): any => http.post('/cert/cert', data),
  certUpdate: (id: number, data: any): any => http.put(`/cert/cert/${id}`, data),
  certDelete: (id: number): any => http.delete(`/cert/cert/${id}`),
  obtainSelfSigned: (id: number): any => http.post(`/cert/cert/${id}/obtain_self_signed`, { id }),
  deploy: (id: number, website_ids: number[], enable_https: boolean = false): any =>
    http.post(`/cert/cert/${id}/deploy`, { id, website_ids, enable_https }),
}
