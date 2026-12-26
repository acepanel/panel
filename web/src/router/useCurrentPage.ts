import { useLocation, useMatches } from 'react-router'

import { useTabStore } from '@/stores'
import type { PageRoute } from '@/types/router'

/** 当前地址对应的路由，只给布局使用，页面内用 useOutletContext */
export function useCurrentPage() {
  return useMatches().at(-1)!.handle as PageRoute
}

/** 当前页标题，打开时在 state.title 指定过的以它为准 */
export function useCurrentTitle() {
  const { pathname } = useLocation()
  const { title } = useCurrentPage()
  return useTabStore((state) => state.tabs.find((tab) => tab.path === pathname)?.title) ?? title
}
