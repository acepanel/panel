import { http } from '@/utils'

export default {
  list: (
    type: 'app' | 'db' | 'http',
    limit: number = 100,
    date: string = '',
    level: string = '',
    keyword: string = '',
  ): any => http.Get('/log/list', { params: { type, limit, date, level, keyword } }),
  dates: (type: 'app' | 'db' | 'http'): any => http.Get('/log/dates', { params: { type } }),
  // 清理指定日期及之前的日志
  clean: (type: 'app' | 'db' | 'http', date: string): any =>
    http.Post('/log/clean', { type, date }),
  ssh: (limit: number = 100): any => http.Get('/log/ssh', { params: { limit } }),
}
