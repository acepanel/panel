import { http } from '@/utils/http'

export default {
  env: (): any => http.get('/apps/minio/env'),
  saveEnv: (env: string): any => http.post('/apps/minio/env', { env }),
}
