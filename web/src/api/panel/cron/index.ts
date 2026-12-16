import { http } from '@/utils'

export default {
  list: (page: number, limit: number): any => http.Get('/cron', { params: { page, limit } }),
  get: (id: number): any => http.Get('/cron/' + id),
  create: (task: any): any => http.Post('/cron', task),
  update: (id: number, task: any): any => http.Put('/cron/' + id, task),
  delete: (id: number): any => http.Delete(`/cron/${id}`),
  status: (id: number, status: boolean): any => http.Post('/cron/' + id + '/status', { status }),
}
