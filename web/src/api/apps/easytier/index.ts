import { http } from '@/utils'

export default {
  config: (): any => http.Get('/apps/easytier/config'),
  saveConfig: (config: string): any => http.Post('/apps/easytier/config', { config }),
}
