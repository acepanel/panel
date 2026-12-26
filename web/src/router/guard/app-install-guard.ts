import { redirect, type MiddlewareFunction } from 'react-router'

import app from '@/api/panel/app'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'
import { WEBSERVER_SLUGS } from '@/utils/webserver'

/** 页面依赖的应用，slugs 逗号分隔，装任一即可 */
function requiredSlugs(path: string) {
  if (path.startsWith('/apps/')) return path.split('/').pop()
  if (path.startsWith('/website')) return WEBSERVER_SLUGS
  if (path.startsWith('/container')) return 'docker,podman'
  return undefined
}

function notInstalled(path: string) {
  if (path.startsWith('/website')) return $gettext('Web server not installed')
  if (path.startsWith('/container')) return $gettext('Container engine not installed')
  return $gettext('App not installed')
}

/** 已安装的结论沿用到登出或有后台任务结束，请求失败时放行 */
export function checkInstalled(path: string): Promise<boolean> {
  const slugs = requiredSlugs(path)
  if (!slugs) return Promise.resolve(true)
  return queryClient
    .fetchQuery({
      queryKey: ['app', 'isInstalled', slugs],
      queryFn: () => app.isInstalled(slugs),
      staleTime: ({ state }) => (state.data ? Infinity : 0),
      gcTime: Infinity,
    })
    .catch(() => true)
}

export const appInstallGuard: MiddlewareFunction = async ({ url }) => {
  if (await checkInstalled(url.pathname)) return
  message.error({ key: 'app-install', content: notInstalled(url.pathname) })
  throw redirect('/app')
}
