import { http } from '@/utils'

export default {
  panel: (): any => http.Get('/home/panel'),
  apps: (): any => http.Get('/home/apps'),
  current: (nets: string[], disks: string[]): any =>
    http.Post('/home/current', { nets, disks }, { meta: { noAlert: true } }),
  systemInfo: (): any => http.Get('/home/system_info'),
  countInfo: (): any => http.Get('/home/count_info'),
  installedEnvironment: (): any => http.Get('/home/installed_environment'),
  // 是否有新版本及待展示的更新日志
  updateInfo: (): any => http.Get('/home/update_info', { meta: { noAlert: true } }),
  // 重启面板
  restart: (): any => http.Post('/home/restart'),
  restartServer: (): any => http.Post('/home/restart_server'),
  topProcesses: (type: string): any => http.Get('/home/top_processes', { params: { type } }),
  runtimeInfo: (): any => http.Get('/home/runtime_info'),
  goroutines: (): any => http.Get('/home/goroutines'),
  // 面板健康问题列表
  health: (): any => http.Get('/home/health', { meta: { noAlert: true } }),
}
