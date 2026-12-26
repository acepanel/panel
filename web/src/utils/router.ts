import type { DataRouter, NavigateOptions } from 'react-router'

let router: DataRouter | undefined

/** 由 createRouter 注入，使 store 与 http 不必引用路由表 */
export function bindRouter(instance: DataRouter) {
  router = instance
}

/** 组件外导航，组件内用 useNavigate。首次导航完成前不执行 */
export async function navigate(to: string, options?: NavigateOptions) {
  await router?.navigate(to, options)
}

export function loginPath({ pathname, search }: { pathname: string; search: string }) {
  return `/login?${new URLSearchParams({ redirect: pathname + search })}`
}

export function toLogin() {
  if (window.location.pathname === '/login') return
  void navigate(loginPath(window.location), { replace: true })
}
