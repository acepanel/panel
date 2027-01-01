import { http } from '@/utils/http'

export default {
  list: (
    type: 'app' | 'db' | 'http',
    limit: number = 100,
    date: string = '',
    level: string = '',
    keyword: string = '',
  ): any => http.get('/log/list', { params: { type, limit, date, level, keyword } }),
  // 导出不限条数
  exportUrl: (
    type: 'app' | 'db' | 'http',
    entryType: string,
    date: string,
    level: string,
    keyword: string,
  ) =>
    `/api/log/export?${new URLSearchParams({ type, entry_type: entryType, date, level, keyword })}`,
  dates: (type: 'app' | 'db' | 'http'): any => http.get('/log/dates', { params: { type } }),
  // 清理指定日期及之前的日志
  clean: (type: 'app' | 'db' | 'http', date: string): any =>
    http.post('/log/clean', { type, date }),
  ssh: (limit: number = 100): any => http.get('/log/ssh', { params: { limit } }),
}
