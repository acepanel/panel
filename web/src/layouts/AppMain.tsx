import { useState, type ReactNode } from 'react'
import { useLocation, useOutlet } from 'react-router'

import { useCurrentPage } from '@/router/useCurrentPage'
import { useTabStore } from '@/stores'

import KeepAlivePage from './KeepAlivePage'

interface TabPageProps {
  path: string
  active: boolean
  keepAlive: boolean
  outlet: ReactNode
}

/** 激活时显示 outlet，切走后固定的保留离开时的页面，未固定的卸载 */
function TabPage({ path, active, keepAlive, outlet }: TabPageProps) {
  const [page, setPage] = useState<ReactNode>(null)
  const next = active ? outlet : keepAlive ? page : null
  if (next !== page) setPage(next)

  return (
    next && (
      <KeepAlivePage path={path} active={active}>
        {next}
      </KeepAlivePage>
    )
  )
}

export default function AppMain() {
  const { pathname } = useLocation()
  const outlet = useOutlet(useCurrentPage())
  const tabs = useTabStore((state) => state.tabs)
  const reloading = useTabStore((state) => state.reloading)

  // 刚进入尚未登记或刚关闭正在跳转时，当前页不在标签页中
  const paths = new Set([...tabs.map((tab) => tab.path), pathname])

  return [...paths].map((path) => (
    <TabPage
      key={path}
      path={path}
      active={path === pathname}
      keepAlive={tabs.some((tab) => tab.path === path && tab.keepAlive)}
      outlet={reloading ? null : outlet}
    />
  ))
}
