import type { App } from 'vue'
import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'

import { setupRouterGuard } from './guard'
import { asyncRoutes, basicRoutes, NOT_FOUND_ROUTE } from './routes'

const isHash = import.meta.env.VITE_USE_HASH === 'true'
export const router = createRouter({
  history: isHash
    ? createWebHashHistory(import.meta.env.VITE_PUBLIC_PATH || '/')
    : createWebHistory(import.meta.env.VITE_PUBLIC_PATH || '/'),
  routes: [...basicRoutes, ...asyncRoutes, NOT_FOUND_ROUTE],
  scrollBehavior: () => ({ left: 0, top: 0 }),
})

export function setupRouter(app: App) {
  setupRouterGuard(router)
  app.use(router)
}
