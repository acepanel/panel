import { http } from '@/utils/http'

export default {
  load: (): any => http.get('/apps/rocketmq/load'),
  config: (): any => http.get('/apps/rocketmq/config'),
  saveConfig: (config: string): any => http.post('/apps/rocketmq/config', { config }),
  configTune: (): any => http.get('/apps/rocketmq/config_tune'),
  saveConfigTune: (data: any): any => http.post('/apps/rocketmq/config_tune', data),
}
