import { asyncRoutes } from '@/router/routes'
import type { RoutesType } from '@/types/router'

export const usePermissionStore = defineStore('permission', {
  state() {
    return {
      hiddenRoutes: <string[]>[],
    }
  },
  getters: {
    allMenus(): RoutesType {
      return asyncRoutes
        .filter((route) => route.name && !route.isHidden)
        .sort((a, b) => (a.meta?.order || 0) - (b.meta?.order || 0))
    },
    menus(): RoutesType {
      return this.allMenus.filter((route) => !this.hiddenRoutes.includes(route.name))
    },
  },
  actions: {
    /** 设置隐藏的菜单 */
    setHiddenRoutes(hiddenRoutes: string[]) {
      this.hiddenRoutes = hiddenRoutes
    },
  },
})
