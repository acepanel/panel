import { http } from '@/utils/http'

export default {
  load: (): any => http.get('/apps/openlitespeed/load'),
  config: (): any => http.get('/apps/openlitespeed/config'),
  saveConfig: (config: string): any => http.post('/apps/openlitespeed/config', { config }),
  errorLog: (): any => http.get('/apps/openlitespeed/error_log'),
  clearErrorLog: (): any => http.post('/apps/openlitespeed/clear_error_log'),
  // 各 PHP 版本的运行协议
  php: (): any => http.get('/apps/openlitespeed/php'),
  setPHP: (version: number, lsapi: boolean): any =>
    http.post('/apps/openlitespeed/php', { version, lsapi }),
  // 服务器级真实 IP 配置
  realIP: (): any => http.get('/apps/openlitespeed/realip'),
  setRealIP: (data: any): any => http.post('/apps/openlitespeed/realip', data),
}
