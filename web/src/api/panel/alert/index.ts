import { http } from '@/utils/http'

export default {
  rules: (page: number, limit: number): any => http.get('/alert/rule', { params: { page, limit } }),
  createRule: (data: any): any => http.post('/alert/rule', data),
  updateRule: (id: number, data: any): any => http.put(`/alert/rule/${id}`, data),
  deleteRule: (id: number): any => http.delete(`/alert/rule/${id}`),
  records: (page: number, limit: number): any =>
    http.get('/alert/record', { params: { page, limit } }),
  clearRecords: (): any => http.post('/alert/record/clear'),
}
