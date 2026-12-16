import { http } from '@/utils'

export default {
  swap: (): any => http.Get('/toolbox_system/swap'),
  updateSwap: (size: number): any => http.Post('/toolbox_system/swap', { size }),
  timezone: (): any => http.Get('/toolbox_system/timezone'),
  updateTimezone: (timezone: string): any => http.Post('/toolbox_system/timezone', { timezone }),
  updateTime: (time: string): any => http.Post('/toolbox_system/time', { time }),
  syncTime: (server?: string): any => http.Post('/toolbox_system/sync_time', { server }),
  ntpServers: (): any => http.Get('/toolbox_system/ntp_servers'),
  updateNtpServers: (servers: string[]): any =>
    http.Post('/toolbox_system/ntp_servers', { servers }),
  hostname: (): any => http.Get('/toolbox_system/hostname'),
  hosts: (): any => http.Get('/toolbox_system/hosts'),
  updateHostname: (hostname: string): any => http.Post('/toolbox_system/hostname', { hostname }),
  updateHosts: (hosts: string): any => http.Post('/toolbox_system/hosts', { hosts }),
}
