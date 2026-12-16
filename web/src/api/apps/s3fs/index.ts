import { http } from '@/utils'

export default {
  mounts: (page: number, limit: number): any =>
    http.Get('/apps/s3fs/mounts', { params: { page, limit } }),
  add: (data: any): any => http.Post('/apps/s3fs/mounts', data),
  delete: (id: number): any => http.Delete('/apps/s3fs/mounts', { id }),
}
