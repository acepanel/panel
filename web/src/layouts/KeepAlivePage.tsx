import { Activity, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

import { PageScope, PageScopeContext } from '@/hooks/useRetained'
import { holdActiveQueries } from '@/utils/query'

interface Props {
  path: string
  active: boolean
  children: ReactNode
}

/** 隐藏时保留状态、DOM 与查询数据，移除时释放 useRetained 创建的资源 */
export default function KeepAlivePage({ path, active, children }: Props) {
  const [page] = useState(() => new PageScope(path))
  const releaseQueries = useRef<() => void>(undefined)

  // 先于页面的 useEffect 清理执行
  useLayoutEffect(() => {
    page.setVisible(active)
    if (!active) releaseQueries.current = page.own(holdActiveQueries())
  }, [page, active])

  // 晚于页面的 useEffect 恢复执行
  useEffect(() => {
    if (active) releaseQueries.current?.()
  }, [active])

  useEffect(
    () => () => {
      if (!page.visible) page.disposeAll()
    },
    [page],
  )

  return (
    <PageScopeContext value={page}>
      <Activity mode={active ? 'visible' : 'hidden'}>{children}</Activity>
    </PageScopeContext>
  )
}
