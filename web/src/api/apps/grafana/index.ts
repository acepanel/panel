import { http } from '@/utils/http'

export default {
  load: (): any => http.get('/apps/grafana/load'),
  config: (): any => http.get('/apps/grafana/config'),
  saveConfig: (config: string): any => http.post('/apps/grafana/config', { config }),
  configTune: (): any => http.get('/apps/grafana/config_tune'),
  saveConfigTune: (data: any): any => http.post('/apps/grafana/config_tune', data),
  datasources: (): any => http.get('/apps/grafana/datasources'),
  createDatasource: (data: any): any => http.post('/apps/grafana/datasources', data),
  updateDatasource: (name: string, data: any): any =>
    http.post(`/apps/grafana/datasources/${encodeURIComponent(name)}`, data),
  deleteDatasource: (name: string): any =>
    http.delete(`/apps/grafana/datasources/${encodeURIComponent(name)}`),
}
