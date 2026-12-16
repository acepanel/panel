import { http } from '@/utils'

export default {
  config: (): any => http.Get('/apps/rsync/config'),
  saveConfig: (config: string): any => http.Post('/apps/rsync/config', { config }),
  modules: (page: number, limit: number): any =>
    http.Get('/apps/rsync/modules', { params: { page, limit } }),
  addModule: (module: any): any => http.Post('/apps/rsync/modules', module),
  deleteModule: (name: string): any => http.Delete(`/apps/rsync/modules/${name}`),
  updateModule: (name: string, module: any): any =>
    http.Post(`/apps/rsync/modules/${name}`, module),
}
