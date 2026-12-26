import { http } from '@/utils/http'

export default {
  swap: (): any => http.get('/toolbox_system/swap'),
  updateSwap: (size: number): any => http.post('/toolbox_system/swap', { size }),
  timezone: (): any => http.get('/toolbox_system/timezone'),
  updateTimezone: (timezone: string): any => http.post('/toolbox_system/timezone', { timezone }),
  updateTime: (time: string): any => http.post('/toolbox_system/time', { time }),
  syncTime: (server?: string): any => http.post('/toolbox_system/sync_time', { server }),
  ntpServers: (): any => http.get('/toolbox_system/ntp_servers'),
  updateNtpServers: (servers: string[]): any =>
    http.post('/toolbox_system/ntp_servers', { servers }),
  hostname: (): any => http.get('/toolbox_system/hostname'),
  hosts: (): any => http.get('/toolbox_system/hosts'),
  updateHostname: (hostname: string): any => http.post('/toolbox_system/hostname', { hostname }),
  updateHosts: (hosts: string): any => http.post('/toolbox_system/hosts', { hosts }),
}
