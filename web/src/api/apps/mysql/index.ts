import { http } from '@/utils/http'

export const createMysqlApi = (slug: string) => ({
  load: (): any => http.get(`/apps/${slug}/load`),
  config: (): any => http.get(`/apps/${slug}/config`),
  saveConfig: (config: string): any => http.post(`/apps/${slug}/config`, { config }),
  slowLog: (): any => http.get(`/apps/${slug}/slow_log`),
  rootPassword: (): any => http.get(`/apps/${slug}/root_password`),
  setRootPassword: (password: string): any =>
    http.post(`/apps/${slug}/root_password`, { password }),
  configTune: (): any => http.get(`/apps/${slug}/config_tune`),
  saveConfigTune: (data: any): any => http.post(`/apps/${slug}/config_tune`, data),
  processes: (): any => http.get(`/apps/${slug}/processes`),
  killProcess: (id: number): any => http.post(`/apps/${slug}/processes/${id}/kill`),
  transactions: (): any => http.get(`/apps/${slug}/transactions`),
  topSQL: (params: any): any => http.get(`/apps/${slug}/top_sql`, { params }),
  enableTopSQL: (): any => http.post(`/apps/${slug}/top_sql/enable`),
  resetTopSQL: (): any => http.post(`/apps/${slug}/top_sql/reset`),
  databases: (): any => http.get(`/apps/${slug}/databases`),
  tables: (params: any): any => http.get(`/apps/${slug}/tables`, { params }),
  runMaintenance: (data: any): any => http.post(`/apps/${slug}/maintenance`, data),
  binlogs: (): any => http.get(`/apps/${slug}/binlogs`),
  purgeBinlog: (file: string): any => http.post(`/apps/${slug}/binlogs/purge`, { file }),
  replication: (): any => http.get(`/apps/${slug}/replication`),
})

export default createMysqlApi('mysql')
