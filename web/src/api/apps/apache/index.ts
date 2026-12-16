import { http } from '@/utils'

export default {
  load: (): any => http.Get('/apps/apache/load'),
  config: (): any => http.Get('/apps/apache/config'),
  saveConfig: (config: string): any => http.Post('/apps/apache/config', { config }),
  errorLog: (): any => http.Get('/apps/apache/error_log'),
  clearErrorLog: (): any => http.Post('/apps/apache/clear_error_log'),
  configTune: (): any => http.Get('/apps/apache/config_tune'),
  saveConfigTune: (data: any): any => http.Post('/apps/apache/config_tune', data),
}
