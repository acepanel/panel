import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

export const listKey = ['project', 'list']

/** 面板设置里项目目录的缺省值 */
export const defaultProjectDir = '/opt/ace/projects'

export const typeLabels = (): Record<string, string> => ({
  general: $gettext('General'),
  go: $gettext('Go'),
  java: $gettext('Java'),
  nodejs: $gettext('Node.js'),
  php: $gettext('PHP'),
  python: $gettext('Python'),
  dotnet: $gettext('.NET'),
})

/** status 为 systemd 的 ActiveState，反复重启时停在 activating */
export const isRunning = (status: string) => ['active', 'activating', 'reloading'].includes(status)

export const refreshList = () => queryClient.invalidateQueries({ queryKey: listKey })

/** 进程可能启动后才退出，3 秒后再取一次状态 */
export const refreshAfterStart = () => {
  setTimeout(refreshList, 3000)
  return refreshList()
}
