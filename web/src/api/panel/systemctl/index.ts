import { http } from '@/utils'

export default {
  // 可被依赖的系统单元
  units: (): any => http.Get('/systemctl/units'),
  status: (service: string): any => http.Get('/systemctl/status', { params: { service } }),
  isEnabled: (service: string): any => http.Get('/systemctl/is_enabled', { params: { service } }),
  enable: (service: string): any => http.Post('/systemctl/enable', { service }),
  disable: (service: string): any => http.Post('/systemctl/disable', { service }),
  restart: (service: string): any => http.Post('/systemctl/restart', { service }),
  reload: (service: string): any => http.Post('/systemctl/reload', { service }),
  start: (service: string): any => http.Post('/systemctl/start', { service }),
  stop: (service: string): any => http.Post('/systemctl/stop', { service }),
  clearLog: (service: string): any => http.Post('/systemctl/clear_log', { service }),
}
