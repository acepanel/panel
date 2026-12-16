import { http } from '@/utils'

export default {
  list: (page: number, limit: number): any =>
    http.Get('/backup_storage', { params: { page, limit } }),
  create: (data: any): any => http.Post('/backup_storage', data),
  update: (id: number, data: any): any => http.Put(`/backup_storage/${id}`, data),
  delete: (id: number): any => http.Delete(`/backup_storage/${id}`),
}
