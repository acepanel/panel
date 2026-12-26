import { http } from '@/utils/http'

export default {
  // 服务名称
  service: (): any => http.get('/apps/supervisor/service'),
  config: (): any => http.get('/apps/supervisor/config'),
  saveConfig: (config: string): any => http.post('/apps/supervisor/config', { config }),
  processes: (page: number, limit: number): any =>
    http.get('/apps/supervisor/processes', { params: { page, limit } }),
  startProcess: (process: string): any => http.post(`/apps/supervisor/processes/${process}/start`),
  stopProcess: (process: string): any => http.post(`/apps/supervisor/processes/${process}/stop`),
  restartProcess: (process: string): any =>
    http.post(`/apps/supervisor/processes/${process}/restart`),
  processLog: (process: string): any => http.get(`/apps/supervisor/processes/${process}/log`),
  processConfig: (process: string): any => http.get(`/apps/supervisor/processes/${process}`),
  saveProcessConfig: (process: string, config: string): any =>
    http.post(`/apps/supervisor/processes/${process}`, { config }),
  processSetting: (process: string): any =>
    http.get(`/apps/supervisor/processes/${process}/setting`),
  saveProcessSetting: (process: string, setting: any): any =>
    http.post(`/apps/supervisor/processes/${process}/setting`, setting),
  createProcess: (process: any): any => http.post('/apps/supervisor/processes', process),
  deleteProcess: (process: string): any => http.delete(`/apps/supervisor/processes/${process}`),
}
