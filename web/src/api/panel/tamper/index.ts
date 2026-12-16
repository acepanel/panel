import { http } from '@/utils'

export default {
  // 状态与环境检测结果
  status: (): any => http.Get('/tamper/status'),
  saveSetting: (data: any): any => http.Post('/tamper/setting', data),
  // 修改 grub 并重启系统
  activateEBPF: (): any => http.Post('/tamper/activate_ebpf'),
  checkPaths: (paths: string[]): any => http.Post('/tamper/check_paths', { paths }),
  protect: (path: string, protect: boolean): any => http.Post('/tamper/protect', { path, protect }),
  rules: (page: number, limit: number): any =>
    http.Get('/tamper/rule', { params: { page, limit } }),
  createRule: (data: any): any => http.Post('/tamper/rule', data),
  updateRule: (id: number, data: any): any => http.Put(`/tamper/rule/${id}`, data),
  deleteRule: (id: number): any => http.Delete(`/tamper/rule/${id}`),
  logs: (page: number, limit: number): any => http.Get('/tamper/log', { params: { page, limit } }),
  clearLogs: (): any => http.Delete('/tamper/log'),
}
