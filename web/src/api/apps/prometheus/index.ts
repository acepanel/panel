import { http } from '@/utils/http'

export default {
  load: (): any => http.get('/apps/prometheus/load'),
  config: (): any => http.get('/apps/prometheus/config'),
  saveConfig: (config: string): any => http.post('/apps/prometheus/config', { config }),
  configTune: (): any => http.get('/apps/prometheus/config_tune'),
  saveConfigTune: (data: any): any => http.post('/apps/prometheus/config_tune', data),
  alertmanagerConfig: (): any => http.get('/apps/prometheus/alertmanager_config'),
  saveAlertmanagerConfig: (config: string): any =>
    http.post('/apps/prometheus/alertmanager_config', { config }),
  exporters: (): any => http.get('/apps/prometheus/exporters'),
  installExporter: (slug: string): any => http.post('/apps/prometheus/exporters', { slug }),
  uninstallExporter: (slug: string): any => http.delete('/apps/prometheus/exporters', { slug }),
  startExporter: (slug: string): any => http.post(`/apps/prometheus/exporters/${slug}/start`),
  stopExporter: (slug: string): any => http.post(`/apps/prometheus/exporters/${slug}/stop`),
  restartExporter: (slug: string): any => http.post(`/apps/prometheus/exporters/${slug}/restart`),
  exporterConfig: (slug: string): any => http.get(`/apps/prometheus/exporters/${slug}/config`),
  saveExporterConfig: (slug: string, config: string): any =>
    http.post(`/apps/prometheus/exporters/${slug}/config`, { config }),
}
