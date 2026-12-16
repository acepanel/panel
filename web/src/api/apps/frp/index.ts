import { http } from '@/utils'

export default {
  config: (name: string): any => http.Get('/apps/frp/config', { params: { name } }),
  saveConfig: (name: string, config: string): any =>
    http.Post('/apps/frp/config', { name, config }),
  user: (name: string): any => http.Get('/apps/frp/user', { params: { name } }),
  saveUser: (name: string, user: string, group: string): any =>
    http.Post('/apps/frp/user', { name, user, group }),
  server: (): any => http.Get('/apps/frp/server'),
  saveServer: (tune: any): any => http.Post('/apps/frp/server', tune),
  client: (): any => http.Get('/apps/frp/client'),
  saveClient: (tune: any): any => http.Post('/apps/frp/client', tune),
  proxies: (page: number, limit: number): any =>
    http.Get('/apps/frp/proxies', { params: { page, limit } }),
  addProxy: (proxy: any): any => http.Post('/apps/frp/proxies', proxy),
  updateProxy: (name: string, proxy: any): any => http.Post(`/apps/frp/proxies/${name}`, proxy),
  deleteProxy: (name: string): any => http.Delete(`/apps/frp/proxies/${name}`),
  visitors: (page: number, limit: number): any =>
    http.Get('/apps/frp/visitors', { params: { page, limit } }),
  addVisitor: (visitor: any): any => http.Post('/apps/frp/visitors', visitor),
  updateVisitor: (name: string, visitor: any): any =>
    http.Post(`/apps/frp/visitors/${name}`, visitor),
  deleteVisitor: (name: string): any => http.Delete(`/apps/frp/visitors/${name}`),
}
