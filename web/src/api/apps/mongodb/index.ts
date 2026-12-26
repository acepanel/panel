import { http } from '@/utils/http'

export default {
  load: (): any => http.get('/apps/mongodb/load'),
  config: (): any => http.get('/apps/mongodb/config'),
  saveConfig: (config: string): any => http.post('/apps/mongodb/config', { config }),
  configTune: (): any => http.get('/apps/mongodb/config_tune'),
  saveConfigTune: (data: any): any => http.post('/apps/mongodb/config_tune', data),
  adminPassword: (): any => http.get('/apps/mongodb/admin_password'),
  setAdminPassword: (password: string): any =>
    http.post('/apps/mongodb/admin_password', { password }),
}
