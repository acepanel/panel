import { http } from '@/utils'

export default {
  types: (): any => http.Get('/environment/types'),
  list: (type?: string, query?: string, installed?: boolean): any =>
    http.Get('/environment/list', { params: { type, query, installed } }),
  install: (type: string, slug: string): any => http.Post('/environment/install', { type, slug }),
  uninstall: (type: string, slug: string): any =>
    http.Post('/environment/uninstall', { type, slug }),
  update: (type: string, slug: string): any => http.Post('/environment/update', { type, slug }),
}
