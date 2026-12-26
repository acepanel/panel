import { http } from '@/utils/http'

export default {
  jails: (page: number, limit: number): any =>
    http.get('/apps/fail2ban/jails', { params: { page, limit } }),
  add: (data: any): any => http.post('/apps/fail2ban/jails', data),
  update: (name: string, data: any): any => http.post(`/apps/fail2ban/jails/${name}`, data),
  delete: (name: string): any => http.delete(`/apps/fail2ban/jails/${name}`),
  jail: (name: string): any => http.get(`/apps/fail2ban/jails/${name}/ban`),
  unban: (name: string, ip: string): any => http.post('/apps/fail2ban/unban', { name, ip }),
  whitelist: (): any => http.get('/apps/fail2ban/white_list'),
  setWhitelist: (ip: string): any => http.post('/apps/fail2ban/white_list', { ip }),
}
