import { http } from '@/utils/http'

export default {
  list: (page: number, limit: number): any => http.get('/webhook', { params: { page, limit } }),
  create: (req: any): any => http.post('/webhook', req),
  update: (id: number, req: any): any => http.put(`/webhook/${id}`, req),
  delete: (id: number): any => http.delete(`/webhook/${id}`),
}
