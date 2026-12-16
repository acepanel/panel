import { http } from '@/utils'

export default {
  env: (): any => http.Get('/apps/minio/env'),
  saveEnv: (env: string): any => http.Post('/apps/minio/env', { env }),
}
