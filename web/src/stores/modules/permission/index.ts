import { create } from 'zustand'

import { menus } from '@/router/routes'

export const usePermissionStore = create<{ hiddenRoutes: string[] }>()(() => ({
  hiddenRoutes: [],
}))

export function useVisibleMenus() {
  const hiddenRoutes = usePermissionStore((state) => state.hiddenRoutes)
  return menus.filter((menu) => !hiddenRoutes.includes(menu.name))
}
