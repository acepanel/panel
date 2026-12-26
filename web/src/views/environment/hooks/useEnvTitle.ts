import { useQuery } from '@tanstack/react-query'
import { useContext, useEffect } from 'react'
import { useOutletContext, useParams } from 'react-router'

import home from '@/api/panel/home'
import { PageScopeContext } from '@/hooks/useRetained'
import { useTabStore } from '@/stores'
import type { PageRoute } from '@/types/router'

/** 环境名加完整版本，顶栏标签还是通用标题时一并改掉 */
export function useEnvTitle(type: string) {
  const { slug } = useParams()
  const { path } = useContext(PageScopeContext)
  const { title } = useOutletContext<PageRoute>()
  const tabTitle = useTabStore((state) => state.tabs.find((tab) => tab.path === path)?.title)

  const { data: env } = useQuery({
    queryKey: ['home', 'installedEnvironment'],
    queryFn: () => home.installedEnvironment(),
  })
  const label: string | undefined = env?.[type]?.find(
    (item: any) => String(item.value) === slug,
  )?.label

  useEffect(() => {
    if (!label || tabTitle !== title) return
    useTabStore.setState(({ tabs }) => ({
      tabs: tabs.map((tab) => (tab.path === path ? { ...tab, title: label } : tab)),
    }))
  }, [label, title, tabTitle, path])

  return label ?? title
}
