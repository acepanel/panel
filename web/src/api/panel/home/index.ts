import { http } from '@/utils/http'

export default {
  panel: (): any => http.get('/home/panel'),
  apps: (): any => http.get('/home/apps'),
  current: (nets: string[], disks: string[]): any =>
    http.post('/home/current', { nets, disks }, { noAlert: true }),
  systemInfo: (): any => http.get('/home/system_info'),
  countInfo: (): any => http.get('/home/count_info'),
  installedEnvironment: (): any => http.get('/home/installed_environment'),
  // 是否有新版本
  checkUpdate: (): Promise<{ update: boolean }> =>
    http.get('/home/check_update', { noAlert: true }),
  // 是否有新版本及待展示的更新日志
  updateInfo: (): any => http.get('/home/update_info', { noAlert: true }),
  // 重启面板
  restart: (): any => http.post('/home/restart'),
  restartServer: (): any => http.post('/home/restart_server'),
  topProcesses: (type: string): any =>
    http.get('/home/top_processes', { params: { type }, noAlert: true }),
  runtimeInfo: (): any => http.get('/home/runtime_info'),
  goroutines: (): any => http.get('/home/goroutines'),
  // 面板健康问题列表
  health: (): any => http.get('/home/health', { noAlert: true }),
}
