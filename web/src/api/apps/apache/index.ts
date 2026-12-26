import { http } from '@/utils/http'

export default {
  load: (): any => http.get('/apps/apache/load'),
  config: (): any => http.get('/apps/apache/config'),
  saveConfig: (config: string): any => http.post('/apps/apache/config', { config }),
  errorLog: (): any => http.get('/apps/apache/error_log'),
  clearErrorLog: (): any => http.post('/apps/apache/clear_error_log'),
  configTune: (): any => http.get('/apps/apache/config_tune'),
  saveConfigTune: (data: any): any => http.post('/apps/apache/config_tune', data),
}
