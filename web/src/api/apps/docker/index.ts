import { http } from '@/utils/http'

export default {
  config: (): any => http.get('/apps/docker/config'),
  updateConfig: (config: string): any => http.post('/apps/docker/config', { config }),
  settings: (): any => http.get('/apps/docker/settings'),
  updateSettings: (settings: any): any => http.post('/apps/docker/settings', { settings }),
}
