import { http } from '@/utils/http'

export default {
  categories: (): any => http.get('/app/categories'),
  list: (
    page: number,
    limit: number,
    category?: string,
    query?: string,
    installed?: boolean,
  ): any => http.get('/app/list', { params: { page, limit, category, query, installed } }),
  install: (slug: string, channel: string | null): any =>
    http.post('/app/install', { slug, channel }),
  uninstall: (slug: string): any => http.post('/app/uninstall', { slug }),
  update: (slug: string): any => http.post('/app/update', { slug }),
  updateShow: (slug: string, show: boolean): any => http.post('/app/update_show', { slug, show }),
  updateOrder: (slugs: string[]): any => http.post('/app/update_order', { slugs }),
  isInstalled: (slugs: string): any => http.get('/app/is_installed', { params: { slugs } }),
  getCustom: (slug: string): any => http.get('/app/custom', { params: { slug } }),
  saveCustom: (slug: string, data: any): any => http.post('/app/custom', { slug, ...data }),
  updateCache: (): any => http.get('/app/update_cache'),
}
