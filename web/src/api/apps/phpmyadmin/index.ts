import { http } from '@/utils/http'

export default {
  info: (): any => http.get('/apps/phpmyadmin/info'),
  // 以指定 MySQL 服务器的凭据登录
  login: (serverID: number): any => http.post('/apps/phpmyadmin/login', { server_id: serverID }),
  port: (port: number): any => http.post('/apps/phpmyadmin/port', { port }),
  config: (): any => http.get('/apps/phpmyadmin/config'),
  updateConfig: (config: string): any => http.post('/apps/phpmyadmin/config', { config }),
  cert: (): any => http.get('/apps/phpmyadmin/cert'),
  updateCert: (data: { mode: string; cert: string; key: string }): any =>
    http.post('/apps/phpmyadmin/cert', data),
}
