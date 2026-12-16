import { http } from '@/utils'

export default {
  config: (): any => http.Get('/apps/caddy/config'),
  saveConfig: (config: string): any => http.Post('/apps/caddy/config', { config }),
  errorLog: (): any => http.Get('/apps/caddy/error_log'),
  clearErrorLog: (): any => http.Post('/apps/caddy/clear_error_log'),
}
