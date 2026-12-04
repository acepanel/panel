import { http } from '@/utils'

export default {
  // 获取信息
  info: (): any => http.Get('/apps/pgadmin/info'),
  // 设置端口
  port: (port: number): any => http.Post('/apps/pgadmin/port', { port }),
  // 同步面板全部 PostgreSQL 服务器并登录,下发会话 Cookie
  login: (): any => http.Post('/apps/pgadmin/login'),
  // 修改管理员账号
  updateUsername: (username: string): any =>
    http.Post('/apps/pgadmin/update_username', { username }),
  // 重置管理员密码
  resetPassword: (password: string): any => http.Post('/apps/pgadmin/reset_password', { password }),
  // 获取访问证书设置
  cert: (): any => http.Get('/apps/pgadmin/cert'),
  // 保存访问证书设置
  updateCert: (data: { mode: string; cert: string; key: string }): any =>
    http.Post('/apps/pgadmin/cert', data),
}
