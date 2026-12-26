import { http } from '@/utils/http'

export default {
  load: (): any => http.get('/apps/postgresql/load'),
  config: (): any => http.get('/apps/postgresql/config'),
  saveConfig: (config: string): any => http.post('/apps/postgresql/config', { config }),
  userConfig: (): any => http.get('/apps/postgresql/user_config'),
  saveUserConfig: (config: string): any => http.post('/apps/postgresql/user_config', { config }),
  log: (): any => http.get('/apps/postgresql/log'),
  postgresPassword: (): any => http.get('/apps/postgresql/postgres_password'),
  setPostgresPassword: (password: string): any =>
    http.post('/apps/postgresql/postgres_password', { password }),
  configTune: (): any => http.get('/apps/postgresql/config_tune'),
  saveConfigTune: (data: any): any => http.post('/apps/postgresql/config_tune', data),
  extensions: (): any => http.get('/apps/postgresql/extensions'),
  installExtension: (slug: string): any => http.post('/apps/postgresql/extensions', { slug }),
  uninstallExtension: (slug: string): any => http.delete('/apps/postgresql/extensions', { slug }),
  enableExtension: (slug: string, database: string): any =>
    http.post('/apps/postgresql/extensions/enable', { slug, database }),
  sessions: (): any => http.get('/apps/postgresql/sessions'),
  terminateSession: (pid: number): any => http.post(`/apps/postgresql/sessions/${pid}/terminate`),
  topSQL: (params: any): any => http.get('/apps/postgresql/top_sql', { params }),
  enableTopSQL: (): any => http.post('/apps/postgresql/top_sql/enable'),
  resetTopSQL: (): any => http.post('/apps/postgresql/top_sql/reset'),
  databases: (): any => http.get('/apps/postgresql/databases'),
  bloat: (params: any): any => http.get('/apps/postgresql/bloat', { params }),
  runMaintenance: (data: any): any => http.post('/apps/postgresql/maintenance', data),
  wal: (): any => http.get('/apps/postgresql/wal'),
  dropReplicationSlot: (slot: string): any =>
    http.delete(`/apps/postgresql/replication_slots/${slot}`),
}
