import { http } from '@/utils'

export default {
  list: (type: string, page: number, limit: number): any =>
    http.Get(`/backup/${type}`, { params: { page, limit } }),
  create: (type: string, target: string | null, storage: number): any =>
    http.Post(`/backup/${type}`, { target, storage }),
  upload: (type: string, formData: FormData): any => http.Post(`/backup/${type}/upload`, formData),
  delete: (type: string, file: string): any => http.Delete(`/backup/${type}/delete`, { file }),
  restore: (type: string, file: string, target: string | null): any =>
    http.Post(`/backup/${type}/restore`, { file, target }),
}
