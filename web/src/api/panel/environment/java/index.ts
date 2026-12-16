import { http } from '@/utils'

export default {
  setCli: (slug: string): any => http.Post(`/environment/java/${slug}/set_cli`),
}
