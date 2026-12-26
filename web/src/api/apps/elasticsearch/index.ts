import { http } from '@/utils/http'

export const createElasticsearchApi = (slug: string) => ({
  load: (): any => http.get(`/apps/${slug}/load`),
  config: (): any => http.get(`/apps/${slug}/config`),
  saveConfig: (config: string): any => http.post(`/apps/${slug}/config`, { config }),
  configTune: (): any => http.get(`/apps/${slug}/config_tune`),
  saveConfigTune: (data: any): any => http.post(`/apps/${slug}/config_tune`, data),
})

export default createElasticsearchApi('elasticsearch')
