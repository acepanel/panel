import { http } from '@/utils'

export default {
  config: (): any => http.Get('/apps/codeserver/config'),
  saveConfig: (config: string): any => http.Post('/apps/codeserver/config', { config }),
}
