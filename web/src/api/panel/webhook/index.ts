import { http } from '@/utils'

export default {
  list: (page: number, limit: number): any => http.Get('/webhook', { params: { page, limit } }),
  create: (req: any): any => http.Post('/webhook', req),
  update: (id: number, req: any): any => http.Put(`/webhook/${id}`, req),
  delete: (id: number): any => http.Delete(`/webhook/${id}`),
}
