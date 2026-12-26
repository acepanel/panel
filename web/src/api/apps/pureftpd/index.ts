import { http } from '@/utils/http'

export default {
  list: (page: number, limit: number): any =>
    http.get('/apps/pureftpd/users', { params: { page, limit } }),
  add: (username: string, password: string, path: string): any =>
    http.post('/apps/pureftpd/users', { username, password, path }),
  delete: (username: string): any => http.delete(`/apps/pureftpd/users/${username}`),
  changePassword: (username: string, password: string): any =>
    http.post(`/apps/pureftpd/users/${username}/password`, { password }),
  port: (): any => http.get('/apps/pureftpd/port'),
  updatePort: (port: number): any => http.post('/apps/pureftpd/port', { port }),
  configTune: (): any => http.get('/apps/pureftpd/config_tune'),
  saveConfigTune: (data: any): any => http.post('/apps/pureftpd/config_tune', data),
}
