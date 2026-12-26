import { http } from '@/utils/http'

export default {
  load: (): any => http.get('/apps/memcached/load'),
  config: (): any => http.get('/apps/memcached/config'),
  updateConfig: (config: string): any => http.post('/apps/memcached/config', { config }),
  configTune: (): any => http.get('/apps/memcached/config_tune'),
  saveConfigTune: (data: any): any => http.post('/apps/memcached/config_tune', data),
}
