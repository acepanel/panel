import { http } from '@/utils'

export default {
  setCli: (slug: string): any => http.Post(`/environment/dotnet/${slug}/set_cli`),
}
