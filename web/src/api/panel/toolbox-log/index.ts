import { http } from '@/utils/http'

export default {
  scan: (type: string): any => http.get('/toolbox_log/scan', { params: { type } }),
  clean: (type: string, paths: string[]): any => http.post('/toolbox_log/clean', { type, paths }),
}
