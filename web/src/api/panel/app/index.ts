import { http } from '@/utils'

export default {
  categories: (): any => http.Get('/app/categories'),
  list: (
    page: number,
    limit: number,
    category?: string,
    query?: string,
    installed?: boolean,
  ): any => http.Get('/app/list', { params: { page, limit, category, query, installed } }),
  install: (slug: string, channel: string | null): any =>
    http.Post('/app/install', { slug, channel }),
  uninstall: (slug: string): any => http.Post('/app/uninstall', { slug }),
  update: (slug: string): any => http.Post('/app/update', { slug }),
  updateShow: (slug: string, show: boolean): any => http.Post('/app/update_show', { slug, show }),
  updateOrder: (slugs: string[]): any => http.Post('/app/update_order', { slugs }),
  isInstalled: (slugs: string): any => http.Get('/app/is_installed', { params: { slugs } }),
  getCustom: (slug: string): any => http.Get('/app/custom', { params: { slug } }),
  saveCustom: (slug: string, data: any): any => http.Post('/app/custom', { slug, ...data }),
  updateCache: (): any => http.Get('/app/update_cache'),
}
