import { http } from '@/utils/http'

export default {
  setCli: (slug: string): any => http.post(`/environment/nodejs/${slug}/set_cli`),
  getRegistry: (slug: string): any => http.get(`/environment/nodejs/${slug}/registry`),
  setRegistry: (slug: string, registry: string): any =>
    http.post(`/environment/nodejs/${slug}/registry`, { registry }),
}
