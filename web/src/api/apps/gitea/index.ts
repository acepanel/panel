import { http } from '@/utils/http'

export default {
  config: (): any => http.get('/apps/gitea/config'),
  saveConfig: (config: string): any => http.post('/apps/gitea/config', { config }),
}
