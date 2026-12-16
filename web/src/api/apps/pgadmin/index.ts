import { http } from '@/utils'

export default {
  info: (): any => http.Get('/apps/pgadmin/info'),
  port: (port: number): any => http.Post('/apps/pgadmin/port', { port }),
  // 同步面板全部 PostgreSQL 服务器后登录
  login: (): any => http.Post('/apps/pgadmin/login'),
  updateUsername: (username: string): any =>
    http.Post('/apps/pgadmin/update_username', { username }),
  resetPassword: (password: string): any => http.Post('/apps/pgadmin/reset_password', { password }),
  cert: (): any => http.Get('/apps/pgadmin/cert'),
  updateCert: (data: { mode: string; cert: string; key: string }): any =>
    http.Post('/apps/pgadmin/cert', data),
}
