import { http } from '@/utils/http'

export const createRedisApi = (slug: string) => ({
  load: (): any => http.get(`/apps/${slug}/load`),
  config: (): any => http.get(`/apps/${slug}/config`),
  saveConfig: (config: string): any => http.post(`/apps/${slug}/config`, { config }),
  configTune: (): any => http.get(`/apps/${slug}/config_tune`),
  saveConfigTune: (data: any): any => http.post(`/apps/${slug}/config_tune`, data),
  slowLog: (): any => http.get(`/apps/${slug}/slow_log`),
  resetSlowLog: (): any => http.post(`/apps/${slug}/slow_log/reset`),
  clients: (): any => http.get(`/apps/${slug}/clients`),
  killClient: (id: number): any => http.post(`/apps/${slug}/clients/kill`, { id }),
  memory: (): any => http.get(`/apps/${slug}/memory`),
  scanBigKeys: (): any => http.post(`/apps/${slug}/bigkeys`),
})

export default createRedisApi('redis')
