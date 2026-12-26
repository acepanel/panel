import { http, type UploadOptions } from '@/utils/http'

export default {
  list: (type: string, page: number, limit: number): any =>
    http.get(`/backup/${type}`, { params: { page, limit } }),
  create: (type: string, target: string | null, storage: number): any =>
    http.post(`/backup/${type}`, { target, storage }),
  upload: (type: string, formData: FormData, options?: UploadOptions): any =>
    http.upload(`/backup/${type}/upload`, formData, options),
  delete: (type: string, file: string): any => http.delete(`/backup/${type}/delete`, { file }),
  restore: (type: string, file: string, target: string | null): any =>
    http.post(`/backup/${type}/restore`, { file, target }),
}
