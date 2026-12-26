import { http } from '@/utils/http'

export default {
  config: (): any => http.get('/apps/codeserver/config'),
  saveConfig: (config: string): any => http.post('/apps/codeserver/config', { config }),
}
