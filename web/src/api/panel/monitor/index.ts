import { http } from '@/utils'

export default {
  setting: (): any => http.Get('/monitor/setting'),
  updateSetting: (data: any): any => http.Post('/monitor/setting', data),
  clear: (): any => http.Post('/monitor/clear'),
  list: (start: number, end: number): any => http.Get('/monitor/list', { params: { start, end } }),
}
