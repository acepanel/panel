import { http } from '@/utils/http'

export default {
  list: (page: number, limit: number): any =>
    http.get('/backup_storage', { params: { page, limit } }),
  create: (data: any): any => http.post('/backup_storage', data),
  update: (id: number, data: any): any => http.put(`/backup_storage/${id}`, data),
  delete: (id: number): any => http.delete(`/backup_storage/${id}`),
}
