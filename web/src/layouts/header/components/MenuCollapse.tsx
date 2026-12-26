import { MenuFoldOutlined, MenuUnfoldOutlined } from '@ant-design/icons'
import { Button } from 'antd'

import { useResponsive } from '@/hooks/useResponsive'
import { useThemeStore } from '@/stores'
import { $gettext } from '@/utils/gettext'

export default function MenuCollapse({ className }: { className?: string }) {
  const { isMobile } = useResponsive()
  const { collapsed, setCollapsed, drawerOpen, setDrawerOpen } = useThemeStore()
  const folded = isMobile ? !drawerOpen : collapsed

  return (
    <Button
      type="text"
      size="large"
      className={className}
      icon={folded ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
      title={$gettext('Menu Zoom')}
      onClick={() => (isMobile ? setDrawerOpen(!drawerOpen) : setCollapsed(!collapsed))}
    />
  )
}
