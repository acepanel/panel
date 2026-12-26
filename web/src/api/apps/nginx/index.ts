import { http } from '@/utils/http'

export const createNginxApi = (slug: string) => ({
  load: (): any => http.get(`/apps/${slug}/load`),
  config: (): any => http.get(`/apps/${slug}/config`),
  saveConfig: (config: string): any => http.post(`/apps/${slug}/config`, { config }),
  errorLog: (): any => http.get(`/apps/${slug}/error_log`),
  clearErrorLog: (): any => http.post(`/apps/${slug}/clear_error_log`),
  configTune: (): any => http.get(`/apps/${slug}/config_tune`),
  saveConfigTune: (data: any): any => http.post(`/apps/${slug}/config_tune`, data),

  stream: {
    listServers: (): any => http.get(`/apps/${slug}/stream/servers`),
    createServer: (data: any): any => http.post(`/apps/${slug}/stream/servers`, data),
    updateServer: (name: string, data: any): any =>
      http.put(`/apps/${slug}/stream/servers/${name}`, data),
    deleteServer: (name: string): any => http.delete(`/apps/${slug}/stream/servers/${name}`),
    listUpstreams: (): any => http.get(`/apps/${slug}/stream/upstreams`),
    createUpstream: (data: any): any => http.post(`/apps/${slug}/stream/upstreams`, data),
    updateUpstream: (name: string, data: any): any =>
      http.put(`/apps/${slug}/stream/upstreams/${name}`, data),
    deleteUpstream: (name: string): any => http.delete(`/apps/${slug}/stream/upstreams/${name}`),
  },
})

export default createNginxApi('nginx')
