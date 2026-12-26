import { http } from '@/utils/http'

export default {
  setting: (): any => http.get('/monitor/setting'),
  updateSetting: (data: any): any => http.post('/monitor/setting', data),
  clear: (): any => http.post('/monitor/clear'),
  list: (start: number, end: number): any => http.get('/monitor/list', { params: { start, end } }),
}
