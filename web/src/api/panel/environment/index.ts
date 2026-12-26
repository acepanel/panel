import { http } from '@/utils/http'

export default {
  types: (): any => http.get('/environment/types'),
  list: (type?: string, query?: string, installed?: boolean): any =>
    http.get('/environment/list', { params: { type, query, installed } }),
  install: (type: string, slug: string): any => http.post('/environment/install', { type, slug }),
  uninstall: (type: string, slug: string): any =>
    http.post('/environment/uninstall', { type, slug }),
  update: (type: string, slug: string): any => http.post('/environment/update', { type, slug }),
}
