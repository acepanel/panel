import { http } from '@/utils'

export const createRedisApi = (slug: string) => ({
  load: (): any => http.Get(`/apps/${slug}/load`),
  config: (): any => http.Get(`/apps/${slug}/config`),
  saveConfig: (config: string): any => http.Post(`/apps/${slug}/config`, { config }),
  configTune: (): any => http.Get(`/apps/${slug}/config_tune`),
  saveConfigTune: (data: any): any => http.Post(`/apps/${slug}/config_tune`, data),
  slowLog: (): any => http.Get(`/apps/${slug}/slow_log`),
  resetSlowLog: (): any => http.Post(`/apps/${slug}/slow_log/reset`),
  clients: (): any => http.Get(`/apps/${slug}/clients`),
  killClient: (id: number): any => http.Post(`/apps/${slug}/clients/kill`, { id }),
  memory: (): any => http.Get(`/apps/${slug}/memory`),
  scanBigKeys: (): any => http.Post(`/apps/${slug}/bigkeys`),
})

export default createRedisApi('redis')
