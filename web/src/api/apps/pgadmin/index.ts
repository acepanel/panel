import { http } from '@/utils/http'

export default {
  info: (): any => http.get('/apps/pgadmin/info'),
  port: (port: number): any => http.post('/apps/pgadmin/port', { port }),
  // 同步面板全部 PostgreSQL 服务器后登录
  login: (): any => http.post('/apps/pgadmin/login'),
  updateUsername: (username: string): any =>
    http.post('/apps/pgadmin/update_username', { username }),
  resetPassword: (password: string): any => http.post('/apps/pgadmin/reset_password', { password }),
  cert: (): any => http.get('/apps/pgadmin/cert'),
  updateCert: (data: { mode: string; cert: string; key: string }): any =>
    http.post('/apps/pgadmin/cert', data),
}
