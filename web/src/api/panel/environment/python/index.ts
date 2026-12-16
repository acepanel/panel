import { http } from '@/utils'

export default {
  setCli: (slug: string): any => http.Post(`/environment/python/${slug}/set_cli`),
  getMirror: (slug: string): any => http.Get(`/environment/python/${slug}/mirror`),
  setMirror: (slug: string, mirror: string): any =>
    http.Post(`/environment/python/${slug}/mirror`, { mirror }),
}
