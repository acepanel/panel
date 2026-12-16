import { http } from '@/utils'

export const createNginxApi = (slug: string) => ({
  load: (): any => http.Get(`/apps/${slug}/load`),
  config: (): any => http.Get(`/apps/${slug}/config`),
  saveConfig: (config: string): any => http.Post(`/apps/${slug}/config`, { config }),
  errorLog: (): any => http.Get(`/apps/${slug}/error_log`),
  clearErrorLog: (): any => http.Post(`/apps/${slug}/clear_error_log`),
  configTune: (): any => http.Get(`/apps/${slug}/config_tune`),
  saveConfigTune: (data: any): any => http.Post(`/apps/${slug}/config_tune`, data),

  stream: {
    listServers: (): any => http.Get(`/apps/${slug}/stream/servers`),
    createServer: (data: any): any => http.Post(`/apps/${slug}/stream/servers`, data),
    updateServer: (name: string, data: any): any =>
      http.Put(`/apps/${slug}/stream/servers/${name}`, data),
    deleteServer: (name: string): any => http.Delete(`/apps/${slug}/stream/servers/${name}`),
    listUpstreams: (): any => http.Get(`/apps/${slug}/stream/upstreams`),
    createUpstream: (data: any): any => http.Post(`/apps/${slug}/stream/upstreams`, data),
    updateUpstream: (name: string, data: any): any =>
      http.Put(`/apps/${slug}/stream/upstreams/${name}`, data),
    deleteUpstream: (name: string): any => http.Delete(`/apps/${slug}/stream/upstreams/${name}`),
  },
})

export default createNginxApi('nginx')
