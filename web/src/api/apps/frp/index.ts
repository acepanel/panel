import { http } from '@/utils/http'

export default {
  config: (name: string): any => http.get('/apps/frp/config', { params: { name } }),
  saveConfig: (name: string, config: string): any =>
    http.post('/apps/frp/config', { name, config }),
  user: (name: string): any => http.get('/apps/frp/user', { params: { name } }),
  saveUser: (name: string, user: string, group: string): any =>
    http.post('/apps/frp/user', { name, user, group }),
  server: (): any => http.get('/apps/frp/server'),
  saveServer: (tune: any): any => http.post('/apps/frp/server', tune),
  client: (): any => http.get('/apps/frp/client'),
  saveClient: (tune: any): any => http.post('/apps/frp/client', tune),
  proxies: (page: number, limit: number): any =>
    http.get('/apps/frp/proxies', { params: { page, limit } }),
  addProxy: (proxy: any): any => http.post('/apps/frp/proxies', proxy),
  updateProxy: (name: string, proxy: any): any => http.post(`/apps/frp/proxies/${name}`, proxy),
  deleteProxy: (name: string): any => http.delete(`/apps/frp/proxies/${name}`),
  visitors: (page: number, limit: number): any =>
    http.get('/apps/frp/visitors', { params: { page, limit } }),
  addVisitor: (visitor: any): any => http.post('/apps/frp/visitors', visitor),
  updateVisitor: (name: string, visitor: any): any =>
    http.post(`/apps/frp/visitors/${name}`, visitor),
  deleteVisitor: (name: string): any => http.delete(`/apps/frp/visitors/${name}`),
}
