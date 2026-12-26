import { http } from '@/utils/http'

export default {
  list: (page: number, limit: number): any => http.get('/ssh', { params: { page, limit } }),
  get: (id: number): any => http.get(`/ssh/${id}`),
  create: (req: any): any => http.post('/ssh', req),
  update: (id: number, req: any): any => http.put(`/ssh/${id}`, req),
  delete: (id: number): any => http.delete(`/ssh/${id}`),
  // id 为 0 表示面板本机
  listFiles: (id: number, path: string): any => http.get(`/ssh/${id}/file`, { params: { path } }),
  // id 为 0 表示面板本机
  mkdir: (id: number, path: string): any => http.post(`/ssh/${id}/mkdir`, { path }),
}
