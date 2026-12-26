import { http } from '@/utils/http'

export default {
  list: (page: number, pageSize: number, category?: string, query?: string): any =>
    http.get(`/template`, { params: { page, limit: pageSize, category, query } }),
  // 用模板创建编排
  create: (data: {
    slug: string
    name: string
    compose: string
    envs: { key: string; value: string }[]
  }): any => http.post('/template', data),
}
