import { http } from '@/utils/http'

export default {
  config: (): any => http.get('/apps/caddy/config'),
  saveConfig: (config: string): any => http.post('/apps/caddy/config', { config }),
  errorLog: (): any => http.get('/apps/caddy/error_log'),
  clearErrorLog: (): any => http.post('/apps/caddy/clear_error_log'),
}
