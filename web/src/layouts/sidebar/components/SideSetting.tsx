import clsx from 'clsx'

import { useResponsive } from '@/hooks/useResponsive'
import MenuCollapse from '@/layouts/header/components/MenuCollapse'
import { useThemeStore, useVisibleMenus } from '@/stores'

import SideMenu from './SideMenu'

/** 设置始终贴底不动，折叠时按钮移到它上方 */
export default function SideSetting() {
  const { isMobile } = useResponsive()
  const collapsed = useThemeStore((state) => state.collapsed) && !isMobile
  const menus = useVisibleMenus().filter(({ group }) => group === 'setting')

  return (
    <div
      className={clsx(
        'relative flex shrink-0 flex-col justify-end border-t border-border-default pb-2 transition-[height] duration-200',
        collapsed ? 'h-24' : 'h-14',
      )}
    >
      <SideMenu menus={menus} className={collapsed ? undefined : 'pe-10'} />
      <MenuCollapse
        className={clsx(
          'absolute end-2 text-text-secondary transition-[bottom,background-color] duration-200',
          collapsed ? 'bottom-12' : 'bottom-2',
        )}
      />
    </div>
  )
}
