import { http } from '@/utils/http'

export default {
  setCli: (slug: string): any => http.post(`/environment/dotnet/${slug}/set_cli`),
}
