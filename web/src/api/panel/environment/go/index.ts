import { http } from '@/utils'

export default {
  setCli: (slug: string): any => http.Post(`/environment/go/${slug}/set_cli`),
  getProxy: (slug: string): any => http.Get(`/environment/go/${slug}/proxy`),
  setProxy: (slug: string, proxy: string): any =>
    http.Post(`/environment/go/${slug}/proxy`, { proxy }),
}
