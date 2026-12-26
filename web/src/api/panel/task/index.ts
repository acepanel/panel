import { http } from '@/utils/http'

export default {
  status: (): any => http.get('/task/status', { noAlert: true }),
  list: (page: number, limit: number): any => http.get('/task', { params: { page, limit } }),
  // 已删除的任务不在结果中
  query: (ids: number[]): any => http.post('/task/query', { ids }, { noAlert: true }),
  delete: (id: number): any => http.delete(`/task/${id}`),
  cancel: (id: number): any => http.post(`/task/${id}/cancel`),
}
