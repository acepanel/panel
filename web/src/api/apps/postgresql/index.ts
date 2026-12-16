import { http } from '@/utils'

export default {
  load: (): any => http.Get('/apps/postgresql/load'),
  config: (): any => http.Get('/apps/postgresql/config'),
  saveConfig: (config: string): any => http.Post('/apps/postgresql/config', { config }),
  userConfig: (): any => http.Get('/apps/postgresql/user_config'),
  saveUserConfig: (config: string): any => http.Post('/apps/postgresql/user_config', { config }),
  log: (): any => http.Get('/apps/postgresql/log'),
  postgresPassword: (): any => http.Get('/apps/postgresql/postgres_password'),
  setPostgresPassword: (password: string): any =>
    http.Post('/apps/postgresql/postgres_password', { password }),
  configTune: (): any => http.Get('/apps/postgresql/config_tune'),
  saveConfigTune: (data: any): any => http.Post('/apps/postgresql/config_tune', data),
  extensions: (): any => http.Get('/apps/postgresql/extensions'),
  installExtension: (slug: string): any => http.Post('/apps/postgresql/extensions', { slug }),
  uninstallExtension: (slug: string): any => http.Delete('/apps/postgresql/extensions', { slug }),
  enableExtension: (slug: string, database: string): any =>
    http.Post('/apps/postgresql/extensions/enable', { slug, database }),
  sessions: (): any => http.Get('/apps/postgresql/sessions'),
  terminateSession: (pid: number): any => http.Post(`/apps/postgresql/sessions/${pid}/terminate`),
  topSQL: (params: any): any => http.Get('/apps/postgresql/top_sql', { params }),
  enableTopSQL: (): any => http.Post('/apps/postgresql/top_sql/enable'),
  resetTopSQL: (): any => http.Post('/apps/postgresql/top_sql/reset'),
  databases: (): any => http.Get('/apps/postgresql/databases'),
  bloat: (params: any): any => http.Get('/apps/postgresql/bloat', { params }),
  runMaintenance: (data: any): any => http.Post('/apps/postgresql/maintenance', data),
  wal: (): any => http.Get('/apps/postgresql/wal'),
  dropReplicationSlot: (slot: string): any =>
    http.Delete(`/apps/postgresql/replication_slots/${slot}`),
}
