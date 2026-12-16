import { http } from '@/utils'

export default {
  scan: (type: string): any => http.Get('/toolbox_log/scan', { params: { type } }),
  clean: (type: string, paths: string[]): any => http.Post('/toolbox_log/clean', { type, paths }),
}
