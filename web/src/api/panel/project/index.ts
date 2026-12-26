import { http } from '@/utils/http'

export default {
  list: (type: string, page: number, limit: number, keyword?: string): any =>
    http.get('/project', { params: { type, page, limit, keyword } }),
  get: (id: number): any => http.get(`/project/${id}`),
  create: (data: any): any => http.post('/project', data),
  update: (id: number, data: any): any => http.put(`/project/${id}`, data),
  // websites 为 true 时同时删除绑定的网站
  delete: (id: number, websites = false): any => http.delete(`/project/${id}`, { websites }),
}
