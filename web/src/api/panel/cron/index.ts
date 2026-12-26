import { http } from '@/utils/http'

export default {
  list: (page: number, limit: number): any => http.get('/cron', { params: { page, limit } }),
  get: (id: number): any => http.get('/cron/' + id),
  create: (task: any): any => http.post('/cron', task),
  update: (id: number, task: any): any => http.put('/cron/' + id, task),
  delete: (id: number): any => http.delete(`/cron/${id}`),
  status: (id: number, status: boolean): any => http.post('/cron/' + id + '/status', { status }),
}
