import { http } from '@/utils'

export default {
  rules: (page: number, limit: number): any => http.Get('/alert/rule', { params: { page, limit } }),
  createRule: (data: any): any => http.Post('/alert/rule', data),
  updateRule: (id: number, data: any): any => http.Put(`/alert/rule/${id}`, data),
  deleteRule: (id: number): any => http.Delete(`/alert/rule/${id}`),
  records: (page: number, limit: number): any =>
    http.Get('/alert/record', { params: { page, limit } }),
  clearRecords: (): any => http.Post('/alert/record/clear'),
}
