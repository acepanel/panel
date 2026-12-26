import { http } from '@/utils/http'

export default {
  setCli: (slug: string): any => http.post(`/environment/go/${slug}/set_cli`),
  getProxy: (slug: string): any => http.get(`/environment/go/${slug}/proxy`),
  setProxy: (slug: string, proxy: string): any =>
    http.post(`/environment/go/${slug}/proxy`, { proxy }),
}
