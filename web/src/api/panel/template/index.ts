import { http } from '@/utils'

export default {
  list: (page: number, pageSize: number, category?: string, query?: string): any =>
    http.Get(`/template`, { params: { page, limit: pageSize, category, query } }),
  // 用模板创建编排
  create: (data: {
    slug: string
    name: string
    compose: string
    envs: { key: string; value: string }[]
  }): any => http.Post('/template', data),
}
