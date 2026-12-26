import { http } from '@/utils/http'

export default {
  config: (): any => http.get('/apps/rsync/config'),
  saveConfig: (config: string): any => http.post('/apps/rsync/config', { config }),
  modules: (page: number, limit: number): any =>
    http.get('/apps/rsync/modules', { params: { page, limit } }),
  addModule: (module: any): any => http.post('/apps/rsync/modules', module),
  deleteModule: (name: string): any => http.delete(`/apps/rsync/modules/${name}`),
  updateModule: (name: string, module: any): any =>
    http.post(`/apps/rsync/modules/${name}`, module),
}
