import { createBrowserRouter, matchPath, redirect, type RouteObject } from 'react-router'

import type { PageRoute } from '@/types/router'
import { readRememberedLogin } from '@/utils/rememberLogin'
import { bindRouter } from '@/utils/router'

import { appInstallGuard, checkInstalled } from './guard/app-install-guard'
import { authGuard, checkLogin } from './guard/auth-guard'
import PageError from './PageError'
import Root from './Root'
import { pages } from './routes'

const toRoute = (page: PageRoute): RouteObject => ({
  path: page.path,
  handle: page,
  lazy: { Component: async () => (await page.component()).default },
})

const redirects = ['/firewall', '/tamper', '/safe/firewall', '/safe/tamper']

const layout = () => import('@/layouts/IndexView')
const login = () => import('@/views/login/IndexView')

/** 启动时提前请求当前页的代码和校验，路由创建后直接沿用 */
export function preload() {
  const { pathname } = window.location
  if (pathname === '/login') return void login()
  void layout()
  void pages.find(({ path }) => matchPath(path, pathname))?.component()
  void checkLogin()
  void checkInstalled(pathname)
}

/** 创建即开始首次导航，须在译文加载完成后调用 */
export function createRouter() {
  const router = createBrowserRouter([
    {
      Component: Root,
      ErrorBoundary: PageError,
      HydrateFallback: () => null,
      children: [
        {
          lazy: { Component: async () => (await layout()).default },
          middleware: [authGuard, appInstallGuard],
          // 错误边界不能与 lazy 写在同一个路由上，否则代码加载失败时白屏
          children: [{ ErrorBoundary: PageError, children: pages.map(toRoute) }],
        },
        ...redirects.map((path) => ({ path, element: null, loader: () => redirect('/safe') })),
        {
          ...toRoute({ path: '/login', title: 'Login', component: login }),
          loader: readRememberedLogin,
        },
        toRoute({
          path: '*',
          title: '404',
          component: () => import('@/views/error-page/NotFound'),
        }),
      ],
    },
  ])
  bindRouter(router)
  return router
}
