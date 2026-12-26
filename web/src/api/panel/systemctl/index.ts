import { http } from '@/utils/http'

export default {
  // 可被依赖的系统单元
  units: (): any => http.get('/systemctl/units'),
  status: (service: string): any => http.get('/systemctl/status', { params: { service } }),
  isEnabled: (service: string): any => http.get('/systemctl/is_enabled', { params: { service } }),
  // 资源占用，CPU 时间与磁盘读写为累计值
  usage: (service: string): any => http.get('/systemctl/usage', { params: { service } }),
  enable: (service: string): any => http.post('/systemctl/enable', { service }),
  disable: (service: string): any => http.post('/systemctl/disable', { service }),
  restart: (service: string): any => http.post('/systemctl/restart', { service }),
  reload: (service: string): any => http.post('/systemctl/reload', { service }),
  start: (service: string): any => http.post('/systemctl/start', { service }),
  stop: (service: string): any => http.post('/systemctl/stop', { service }),
  clearLog: (service: string): any => http.post('/systemctl/clear_log', { service }),
}
