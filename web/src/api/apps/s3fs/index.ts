import { http } from '@/utils/http'

export default {
  mounts: (page: number, limit: number): any =>
    http.get('/apps/s3fs/mounts', { params: { page, limit } }),
  add: (data: any): any => http.post('/apps/s3fs/mounts', data),
  delete: (id: number): any => http.delete('/apps/s3fs/mounts', { id }),
}
