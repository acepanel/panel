import { Drawer, Layout } from 'antd'
import { useEffect, useLayoutEffect } from 'react'
import { useLocation } from 'react-router'

import HealthBanner from '@/components/system/HealthBanner'
import { usePx } from '@/design/scale'
import { useResponsive } from '@/hooks/useResponsive'
import { useCurrentPage } from '@/router/useCurrentPage'
import { useTabStore, useThemeStore } from '@/stores'

import AppMain from './AppMain'
import AppHeader from './header/IndexView'
import SideBar from './sidebar/IndexView'
import { useSiderWidth } from './sidebar/useSiderWidth'

export default function IndexView() {
  const { breakpoint, isMobile } = useResponsive()
  const px = usePx()
  const siderWidth = useSiderWidth()
  const { collapsed, setCollapsed, drawerOpen, setDrawerOpen } = useThemeStore()
  const { title, keepAlive = false } = useCurrentPage()
  const addTab = useTabStore((state) => state.addTab)
  const location = useLocation()

  useEffect(() => {
    addTab({ path: location.pathname, title: location.state?.title ?? title, keepAlive })
  }, [addTab, location, title, keepAlive])

  // 平板进入时折叠侧边栏，绘制前完成以免闪动
  useLayoutEffect(() => {
    if (breakpoint === 'tablet') setCollapsed(true)
  }, [breakpoint, setCollapsed])

  return (
    <Layout hasSider className="h-full">
      {isMobile ? (
        <Drawer
          placement="left"
          size={240}
          open={drawerOpen}
          closable={false}
          classNames={{ body: 'bg-bg-elevated p-0' }}
          onClose={() => setDrawerOpen(false)}
        >
          <SideBar />
        </Drawer>
      ) : (
        <Layout.Sider
          theme="light"
          trigger={null}
          collapsible
          collapsed={collapsed}
          width={siderWidth}
          // 含 1px 边框
          collapsedWidth={px(56) + 1}
          className="border-r border-border-default"
        >
          <SideBar />
        </Layout.Sider>
      )}
      <Layout>
        <Layout.Header className="flex items-center border-b border-border-default bg-bg-elevated px-4">
          <AppHeader />
        </Layout.Header>
        <HealthBanner />
        <Layout.Content className="flex flex-col overflow-hidden">
          <AppMain />
        </Layout.Content>
      </Layout>
    </Layout>
  )
}
