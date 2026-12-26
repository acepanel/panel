import { http } from '@/utils/http'

export default {
  load: (): any => http.get('/apps/kafka/load'),
  config: (): any => http.get('/apps/kafka/config'),
  saveConfig: (config: string): any => http.post('/apps/kafka/config', { config }),
  configTune: (): any => http.get('/apps/kafka/config_tune'),
  saveConfigTune: (data: any): any => http.post('/apps/kafka/config_tune', data),
}
