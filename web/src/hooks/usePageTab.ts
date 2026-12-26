import { useContext } from 'react'

import { PageScopeContext } from '@/hooks/useRetained'
import { useTabStore } from '@/stores'

/** 页面顶层标签的选中项，切走再回来或刷新后仍在，可用 openPage 直达 */
export function usePageTab(defaultKey: string) {
  const { path } = useContext(PageScopeContext)
  const value = useTabStore((state) => state.views[path]) ?? defaultKey

  return [value, (key: string) => useTabStore.getState().setView(path, key)] as const
}
