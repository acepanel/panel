import { http } from '@/utils'

export default {
  // 服务名称
  service: (): any => http.Get('/apps/supervisor/service'),
  config: (): any => http.Get('/apps/supervisor/config'),
  saveConfig: (config: string): any => http.Post('/apps/supervisor/config', { config }),
  processes: (page: number, limit: number): any =>
    http.Get('/apps/supervisor/processes', { params: { page, limit } }),
  startProcess: (process: string): any => http.Post(`/apps/supervisor/processes/${process}/start`),
  stopProcess: (process: string): any => http.Post(`/apps/supervisor/processes/${process}/stop`),
  restartProcess: (process: string): any =>
    http.Post(`/apps/supervisor/processes/${process}/restart`),
  processLog: (process: string): any => http.Get(`/apps/supervisor/processes/${process}/log`),
  processConfig: (process: string): any => http.Get(`/apps/supervisor/processes/${process}`),
  saveProcessConfig: (process: string, config: string): any =>
    http.Post(`/apps/supervisor/processes/${process}`, { config }),
  processSetting: (process: string): any =>
    http.Get(`/apps/supervisor/processes/${process}/setting`),
  saveProcessSetting: (process: string, setting: any): any =>
    http.Post(`/apps/supervisor/processes/${process}/setting`, setting),
  createProcess: (process: any): any => http.Post('/apps/supervisor/processes', process),
  deleteProcess: (process: string): any => http.Delete(`/apps/supervisor/processes/${process}`),
}
