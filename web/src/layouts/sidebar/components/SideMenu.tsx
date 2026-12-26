import { Menu } from 'antd'
import clsx from 'clsx'
import { Link, useLocation } from 'react-router'

import { usePx } from '@/design/scale'
import { translateTitle } from '@/locales/menu'
import { pages } from '@/router/routes'
import { useTabStore, useThemeStore, type useVisibleMenus } from '@/stores'

/** 没有菜单项的页面归到入口所在的菜单 */
const parents: Record<string, string> = { apps: '/app', environment: '/app', update: '/' }

const preload = (path: string) => void pages.find((page) => page.path === path)?.component()

interface SideMenuProps {
  menus: ReturnType<typeof useVisibleMenus>
  className?: string
}

export default function SideMenu({ menus, className }: SideMenuProps) {
  const { pathname } = useLocation()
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
      inlineIndent={px(12)}
      className={clsx('border-e-0', className)}
      selectedKeys={[parents[pathname.split('/')[1]!] ?? pathname]}
      items={menus.map(({ path, title, group, icon: Icon }, index) => ({
        key: path,
        icon: <Icon />,
        // 外层文字已有变色过渡，再叠一层会比图标慢一倍
        label: (
          <Link to={path} className="transition-none">
            {translateTitle(title)}
          </Link>
        ),
        // 固定内边距和最小宽度，折叠动画中图标不移动也不被裁切
        className: clsx('min-w-10 px-3', index > 0 && menus[index - 1]!.group !== group && 'mt-4'),
        onMouseEnter: () => preload(path),
      }))}
      onClick={({ key }) => handleClick(key)}
    />
  )
}
