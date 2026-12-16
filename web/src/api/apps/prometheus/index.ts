import { http } from '@/utils'

export default {
  load: (): any => http.Get('/apps/prometheus/load'),
  config: (): any => http.Get('/apps/prometheus/config'),
  saveConfig: (config: string): any => http.Post('/apps/prometheus/config', { config }),
  configTune: (): any => http.Get('/apps/prometheus/config_tune'),
  saveConfigTune: (data: any): any => http.Post('/apps/prometheus/config_tune', data),
  alertmanagerConfig: (): any => http.Get('/apps/prometheus/alertmanager_config'),
  saveAlertmanagerConfig: (config: string): any =>
    http.Post('/apps/prometheus/alertmanager_config', { config }),
  exporters: (): any => http.Get('/apps/prometheus/exporters'),
  installExporter: (slug: string): any => http.Post('/apps/prometheus/exporters', { slug }),
  uninstallExporter: (slug: string): any => http.Delete('/apps/prometheus/exporters', { slug }),
  startExporter: (slug: string): any => http.Post(`/apps/prometheus/exporters/${slug}/start`),
  stopExporter: (slug: string): any => http.Post(`/apps/prometheus/exporters/${slug}/stop`),
  restartExporter: (slug: string): any => http.Post(`/apps/prometheus/exporters/${slug}/restart`),
  exporterConfig: (slug: string): any => http.Get(`/apps/prometheus/exporters/${slug}/config`),
  saveExporterConfig: (slug: string, config: string): any =>
    http.Post(`/apps/prometheus/exporters/${slug}/config`, { config }),
}
