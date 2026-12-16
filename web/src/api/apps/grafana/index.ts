import { http } from '@/utils'

export default {
  load: (): any => http.Get('/apps/grafana/load'),
  config: (): any => http.Get('/apps/grafana/config'),
  saveConfig: (config: string): any => http.Post('/apps/grafana/config', { config }),
  configTune: (): any => http.Get('/apps/grafana/config_tune'),
  saveConfigTune: (data: any): any => http.Post('/apps/grafana/config_tune', data),
  datasources: (): any => http.Get('/apps/grafana/datasources'),
  createDatasource: (data: any): any => http.Post('/apps/grafana/datasources', data),
  updateDatasource: (name: string, data: any): any =>
    http.Post(`/apps/grafana/datasources/${encodeURIComponent(name)}`, data),
  deleteDatasource: (name: string): any =>
    http.Delete(`/apps/grafana/datasources/${encodeURIComponent(name)}`),
}
