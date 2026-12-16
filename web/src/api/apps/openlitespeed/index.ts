import { http } from '@/utils'

export default {
  load: (): any => http.Get('/apps/openlitespeed/load'),
  config: (): any => http.Get('/apps/openlitespeed/config'),
  saveConfig: (config: string): any => http.Post('/apps/openlitespeed/config', { config }),
  errorLog: (): any => http.Get('/apps/openlitespeed/error_log'),
  clearErrorLog: (): any => http.Post('/apps/openlitespeed/clear_error_log'),
  // 各 PHP 版本的运行协议
  php: (): any => http.Get('/apps/openlitespeed/php'),
  setPHP: (version: number, lsapi: boolean): any =>
    http.Post('/apps/openlitespeed/php', { version, lsapi }),
  // 服务器级真实 IP 配置
  realIP: (): any => http.Get('/apps/openlitespeed/realip'),
  setRealIP: (data: any): any => http.Post('/apps/openlitespeed/realip', data),
}
