import { http } from '@/utils'

export default {
  list: (type: string, page: number, limit: number, keyword?: string): any =>
    http.Get('/project', { params: { type, page, limit, keyword } }),
  get: (id: number): any => http.Get(`/project/${id}`),
  create: (data: any): any => http.Post('/project', data),
  update: (id: number, data: any): any => http.Put(`/project/${id}`, data),
  // websites 为 true 时同时删除绑定的网站
  delete: (id: number, websites = false): any => http.Delete(`/project/${id}`, { websites }),
}
