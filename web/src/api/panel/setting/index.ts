import { http } from '@/utils'

export default {
  list: (): any => http.Get('/setting'),
  update: (settings: any): any => http.Post('/setting', settings),
  obtainCert: (): any => http.Post('/setting/obtain_cert'),
  getMemo: (): any => http.Get('/setting/memo'),
  updateMemo: (content: string): any => http.Post('/setting/memo', { content }),
}
