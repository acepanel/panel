import clsx from 'clsx'

import { useResponsive } from '@/hooks/useResponsive'
import MenuCollapse from '@/layouts/header/components/MenuCollapse'
import { useThemeStore, useVisibleMenus } from '@/stores'

import SideMenu from './SideMenu'

export default function SideSetting() {
  const { isMobile } = useResponsive()
  const collapsed = useThemeStore((state) => state.collapsed)
  const menus = useVisibleMenus().filter(({ group }) => group === 'setting')

  return (
    <div
      className={clsx(
        'flex shrink-0 border-t border-border-default py-2',
        isMobile || !collapsed ? 'items-center pr-2' : 'flex-col items-center gap-1',
      )}
    >
      <SideMenu menus={menus} className={isMobile || !collapsed ? 'min-w-0 flex-1' : 'w-full'} />
      <MenuCollapse className="text-text-secondary" />
    </div>
  )
}
