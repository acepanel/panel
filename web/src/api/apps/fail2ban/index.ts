import { http } from '@/utils'

export default {
  jails: (page: number, limit: number): any =>
    http.Get('/apps/fail2ban/jails', { params: { page, limit } }),
  add: (data: any): any => http.Post('/apps/fail2ban/jails', data),
  update: (name: string, data: any): any => http.Post(`/apps/fail2ban/jails/${name}`, data),
  delete: (name: string): any => http.Delete(`/apps/fail2ban/jails/${name}`),
  jail: (name: string): any => http.Get(`/apps/fail2ban/jails/${name}/ban`),
  unban: (name: string, ip: string): any => http.Post('/apps/fail2ban/unban', { name, ip }),
  whitelist: (): any => http.Get('/apps/fail2ban/white_list'),
  setWhitelist: (ip: string): any => http.Post('/apps/fail2ban/white_list', { ip }),
}
