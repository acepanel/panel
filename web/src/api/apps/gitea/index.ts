import { http } from '@/utils'

export default {
  config: (): any => http.Get('/apps/gitea/config'),
  saveConfig: (config: string): any => http.Post('/apps/gitea/config', { config }),
}
