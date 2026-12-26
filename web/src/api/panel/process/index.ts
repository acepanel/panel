import { http } from '@/utils/http'

interface ProcessListParams {
  page: number
  limit: number
  sort?: string // pid, name, cpu, rss, start_time, ppid, num_threads
  order?: string // asc, desc
  status?: string // R, S, T, I, Z, W, L
  keyword?: string
}

export default {
  list: (params: ProcessListParams) => http.get(`/process`, { params }),
  detail: (pid: number) => http.get(`/process/detail`, { params: { pid } }),
  signal: (pid: number, signal: number) => http.post(`/process/signal`, { pid, signal }),
}
