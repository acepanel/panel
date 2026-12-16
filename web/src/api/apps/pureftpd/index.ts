import { http } from '@/utils'

export default {
  list: (page: number, limit: number): any =>
    http.Get('/apps/pureftpd/users', { params: { page, limit } }),
  add: (username: string, password: string, path: string): any =>
    http.Post('/apps/pureftpd/users', { username, password, path }),
  delete: (username: string): any => http.Delete(`/apps/pureftpd/users/${username}`),
  changePassword: (username: string, password: string): any =>
    http.Post(`/apps/pureftpd/users/${username}/password`, { password }),
  port: (): any => http.Get('/apps/pureftpd/port'),
  updatePort: (port: number): any => http.Post('/apps/pureftpd/port', { port }),
  configTune: (): any => http.Get('/apps/pureftpd/config_tune'),
  saveConfigTune: (data: any): any => http.Post('/apps/pureftpd/config_tune', data),
}
