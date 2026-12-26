import { Menu } from 'antd'
import { Link, useLocation } from 'react-router'

import { usePx } from '@/design/scale'
import { translateTitle } from '@/locales/menu'
import { pages } from '@/router/routes'
import { useTabStore, useThemeStore, useVisibleMenus } from '@/stores'

/** 没有菜单项的页面归到入口所在的菜单 */
const parents: Record<string, string> = { apps: '/app', environment: '/app', update: '/' }

const preload = (path: string) => void pages.find((page) => page.path === path)?.component()

export default function SideMenu() {
  const { pathname } = useLocation()
  const menus = useVisibleMenus()
  const px = usePx()
  const setDrawerOpen = useThemeStore((state) => state.setDrawerOpen)

  const handleClick = (path: string) => {
    setDrawerOpen(false)
    if (path !== pathname) return
    // 再次点击当前菜单时刷新，固定的标签页除外
    const { tabs, reloadTab } = useTabStore.getState()
    if (!tabs.find((tab) => tab.path === path)?.keepAlive) reloadTab()
  }

  return (
    <Menu
      mode="inline"
      inlineIndent={px(16)}
      className="cus-scroll-y min-h-0 flex-1 border-e-0"
      selectedKeys={[parents[pathname.split('/')[1]!] ?? pathname]}
      items={menus.map(({ path, title, icon: Icon }) => ({
        key: path,
        icon: <Icon />,
        label: <Link to={path}>{translateTitle(title)}</Link>,
        onMouseEnter: () => preload(path),
      }))}
      onClick={({ key }) => handleClick(key)}
    />
  )
}
