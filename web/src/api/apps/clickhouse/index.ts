import { http } from '@/utils/http'

export default {
  load: (): any => http.get('/apps/clickhouse/load'),
  config: (): any => http.get('/apps/clickhouse/config'),
  saveConfig: (config: string): any => http.post('/apps/clickhouse/config', { config }),
  configTune: (): any => http.get('/apps/clickhouse/config_tune'),
  saveConfigTune: (data: any): any => http.post('/apps/clickhouse/config_tune', data),
  defaultPassword: (): any => http.get('/apps/clickhouse/default_password'),
  setDefaultPassword: (password: string): any =>
    http.post('/apps/clickhouse/default_password', { password }),
}
