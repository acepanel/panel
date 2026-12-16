import { http } from '@/utils'

export default {
  setCli: (slug: string): any => http.Post(`/environment/nodejs/${slug}/set_cli`),
  getRegistry: (slug: string): any => http.Get(`/environment/nodejs/${slug}/registry`),
  setRegistry: (slug: string, registry: string): any =>
    http.Post(`/environment/nodejs/${slug}/registry`, { registry }),
}
