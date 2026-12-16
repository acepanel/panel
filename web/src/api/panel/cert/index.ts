import { http } from '@/utils'

export default {
  caProviders: (): any => http.Get('/cert/ca_providers'),
  dnsProviders: (): any => http.Get('/cert/dns_providers'),
  algorithms: (): any => http.Get('/cert/algorithms'),
  accounts: (page: number, limit: number): any =>
    http.Get('/cert/account', { params: { page, limit } }),
  accountCreate: (data: any): any => http.Post('/cert/account', data),
  accountUpdate: (id: number, data: any): any => http.Put(`/cert/account/${id}`, data),
  accountDelete: (id: number): any => http.Delete(`/cert/account/${id}`),
  dns: (page: number, limit: number): any => http.Get('/cert/dns', { params: { page, limit } }),
  dnsCreate: (data: any): any => http.Post('/cert/dns', data),
  dnsUpdate: (id: number, data: any): any => http.Put(`/cert/dns/${id}`, data),
  dnsDelete: (id: number): any => http.Delete(`/cert/dns/${id}`),
  certs: (page: number, limit: number): any => http.Get('/cert/cert', { params: { page, limit } }),
  certUpload: (data: any): any => http.Post('/cert/cert/upload', data),
  certCreate: (data: any): any => http.Post('/cert/cert', data),
  certUpdate: (id: number, data: any): any => http.Put(`/cert/cert/${id}`, data),
  certDelete: (id: number): any => http.Delete(`/cert/cert/${id}`),
  obtainSelfSigned: (id: number): any => http.Post(`/cert/cert/${id}/obtain_self_signed`, { id }),
  deploy: (id: number, website_ids: number[], enable_https: boolean = false): any =>
    http.Post(`/cert/cert/${id}/deploy`, { id, website_ids, enable_https }),
}
