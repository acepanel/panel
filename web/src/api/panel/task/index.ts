import { http } from '@/utils'

export default {
  status: (): any => http.Get('/task/status', { meta: { noAlert: true } }),
  list: (page: number, limit: number): any => http.Get('/task', { params: { page, limit } }),
  // 已删除的任务不在结果中
  query: (ids: number[]): any => http.Post('/task/query', { ids }, { meta: { noAlert: true } }),
  delete: (id: number): any => http.Delete(`/task/${id}`),
  cancel: (id: number): any => http.Post(`/task/${id}/cancel`),
}
