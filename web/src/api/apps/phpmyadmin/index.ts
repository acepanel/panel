import { http } from '@/utils'

export default {
  info: (): any => http.Get('/apps/phpmyadmin/info'),
  // 以指定 MySQL 服务器的凭据登录
  login: (serverID: number): any => http.Post('/apps/phpmyadmin/login', { server_id: serverID }),
  port: (port: number): any => http.Post('/apps/phpmyadmin/port', { port }),
  config: (): any => http.Get('/apps/phpmyadmin/config'),
  updateConfig: (config: string): any => http.Post('/apps/phpmyadmin/config', { config }),
  cert: (): any => http.Get('/apps/phpmyadmin/cert'),
  updateCert: (data: { mode: string; cert: string; key: string }): any =>
    http.Post('/apps/phpmyadmin/cert', data),
}
