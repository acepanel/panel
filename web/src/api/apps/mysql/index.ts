import { http } from '@/utils'

export const createMysqlApi = (slug: string) => ({
  load: (): any => http.Get(`/apps/${slug}/load`),
  config: (): any => http.Get(`/apps/${slug}/config`),
  saveConfig: (config: string): any => http.Post(`/apps/${slug}/config`, { config }),
  slowLog: (): any => http.Get(`/apps/${slug}/slow_log`),
  rootPassword: (): any => http.Get(`/apps/${slug}/root_password`),
  setRootPassword: (password: string): any =>
    http.Post(`/apps/${slug}/root_password`, { password }),
  configTune: (): any => http.Get(`/apps/${slug}/config_tune`),
  saveConfigTune: (data: any): any => http.Post(`/apps/${slug}/config_tune`, data),
  processes: (): any => http.Get(`/apps/${slug}/processes`),
  killProcess: (id: number): any => http.Post(`/apps/${slug}/processes/${id}/kill`),
  transactions: (): any => http.Get(`/apps/${slug}/transactions`),
  topSQL: (params: any): any => http.Get(`/apps/${slug}/top_sql`, { params }),
  enableTopSQL: (): any => http.Post(`/apps/${slug}/top_sql/enable`),
  resetTopSQL: (): any => http.Post(`/apps/${slug}/top_sql/reset`),
  databases: (): any => http.Get(`/apps/${slug}/databases`),
  tables: (params: any): any => http.Get(`/apps/${slug}/tables`, { params }),
  runMaintenance: (data: any): any => http.Post(`/apps/${slug}/maintenance`, data),
  binlogs: (): any => http.Get(`/apps/${slug}/binlogs`),
  purgeBinlog: (file: string): any => http.Post(`/apps/${slug}/binlogs/purge`, { file }),
  replication: (): any => http.Get(`/apps/${slug}/replication`),
})

export default createMysqlApi('mysql')
