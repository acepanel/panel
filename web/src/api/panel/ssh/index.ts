import { http } from '@/utils'

export default {
  list: (page: number, limit: number): any => http.Get('/ssh', { params: { page, limit } }),
  get: (id: number): any => http.Get(`/ssh/${id}`),
  create: (req: any): any => http.Post('/ssh', req),
  update: (id: number, req: any): any => http.Put(`/ssh/${id}`, req),
  delete: (id: number): any => http.Delete(`/ssh/${id}`),
  // id 为 0 表示面板本机
  listFiles: (id: number, path: string): any => http.Get(`/ssh/${id}/file`, { params: { path } }),
  // id 为 0 表示面板本机
  mkdir: (id: number, path: string): any => http.Post(`/ssh/${id}/mkdir`, { path }),
}
