import { http } from '@/utils/http'

export default {
  setCli: (slug: number): any => http.post(`/environment/php/${slug}/set_cli`),
  phpinfo: (slug: number): any => http.get(`/environment/php/${slug}/phpinfo`),
  config: (slug: number): any => http.get(`/environment/php/${slug}/config`),
  saveConfig: (slug: number, config: string): any =>
    http.post(`/environment/php/${slug}/config`, { config }),
  fpmConfig: (slug: number): any => http.get(`/environment/php/${slug}/fpm_config`),
  saveFPMConfig: (slug: number, config: string): any =>
    http.post(`/environment/php/${slug}/fpm_config`, { config }),
  load: (slug: number): any => http.get(`/environment/php/${slug}/load`),
  log: (slug: number): any => http.get(`/environment/php/${slug}/log`),
  slowLog: (slug: number): any => http.get(`/environment/php/${slug}/slow_log`),
  modules: (slug: number): any => http.get(`/environment/php/${slug}/modules`),
  installModule: (slug: number, module: string): any =>
    http.post(`/environment/php/${slug}/modules`, { slug: module }),
  uninstallModule: (slug: number, module: string): any =>
    http.delete(`/environment/php/${slug}/modules`, { slug: module }),
  configTune: (slug: number): any => http.get(`/environment/php/${slug}/config_tune`),
  saveConfigTune: (slug: number, data: any): any =>
    http.post(`/environment/php/${slug}/config_tune`, data),
  cleanSession: (slug: number): any => http.post(`/environment/php/${slug}/clean_session`),
  processes: (slug: number): any => http.get(`/environment/php/${slug}/processes`),
  opcache: (slug: number): any => http.get(`/environment/php/${slug}/opcache`),
  resetOpcache: (slug: number): any => http.post(`/environment/php/${slug}/opcache/reset`),
  composer: (slug: number): any => http.get(`/environment/php/${slug}/composer`),
  installComposer: (slug: number): any => http.post(`/environment/php/${slug}/composer/install`),
  setComposerMirror: (slug: number, mirror: string): any =>
    http.post(`/environment/php/${slug}/composer/mirror`, { mirror }),
}
