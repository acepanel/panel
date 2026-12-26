import { http } from '@/utils/http'

export default {
  setCli: (slug: string): any => http.post(`/environment/python/${slug}/set_cli`),
  getMirror: (slug: string): any => http.get(`/environment/python/${slug}/mirror`),
  setMirror: (slug: string, mirror: string): any =>
    http.post(`/environment/python/${slug}/mirror`, { mirror }),
}
