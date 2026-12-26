import { http } from '@/utils/http'

export default {
  // 状态与环境检测结果
  status: (): any => http.get('/tamper/status'),
  saveSetting: (data: any): any => http.post('/tamper/setting', data),
  // 修改 grub 并重启系统
  activateEBPF: (): any => http.post('/tamper/activate_ebpf'),
  checkPaths: (paths: string[]): any => http.post('/tamper/check_paths', { paths }),
  protect: (path: string, protect: boolean): any => http.post('/tamper/protect', { path, protect }),
  rules: (page: number, limit: number): any =>
    http.get('/tamper/rule', { params: { page, limit } }),
  createRule: (data: any): any => http.post('/tamper/rule', data),
  updateRule: (id: number, data: any): any => http.put(`/tamper/rule/${id}`, data),
  deleteRule: (id: number): any => http.delete(`/tamper/rule/${id}`),
  logs: (page: number, limit: number): any => http.get('/tamper/log', { params: { page, limit } }),
  clearLogs: (): any => http.delete('/tamper/log'),
}
