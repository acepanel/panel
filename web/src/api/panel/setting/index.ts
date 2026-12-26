import { http } from '@/utils/http'

export default {
  list: (): any => http.get('/setting'),
  update: (settings: any): any => http.post('/setting', settings),
  obtainCert: (): any => http.post('/setting/obtain_cert'),
  getMemo: (): any => http.get('/setting/memo'),
  updateMemo: (content: string): any => http.post('/setting/memo', { content }),
}
