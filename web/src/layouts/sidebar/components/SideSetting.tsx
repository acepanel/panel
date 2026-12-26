import clsx from 'clsx'

import { useResponsive } from '@/hooks/useResponsive'
import MenuCollapse from '@/layouts/header/components/MenuCollapse'
import { useThemeStore } from '@/stores'

export default function SideSetting() {
  const { isMobile } = useResponsive()
  const collapsed = useThemeStore((state) => state.collapsed)

  return (
    <div
      className={clsx(
        'flex h-14 shrink-0 items-center',
        // 图标与菜单图标对齐
        isMobile || !collapsed ? 'px-3' : 'justify-center',
      )}
    >
      <MenuCollapse />
    </div>
  )
}
