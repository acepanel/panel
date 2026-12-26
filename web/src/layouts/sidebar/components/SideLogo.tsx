import { Typography } from 'antd'
import clsx from 'clsx'
import { Link } from 'react-router'

import logoImg from '@/assets/images/logo.svg'
import { useResponsive } from '@/hooks/useResponsive'
import { useThemeStore } from '@/stores'

export default function SideLogo() {
  const { isMobile } = useResponsive()
  const { name, logo, collapsed, setDrawerOpen } = useThemeStore()

  return (
    <Link
      to="/"
      className="flex h-14 shrink-0 items-center gap-2 ps-3 pe-2"
      onClick={() => setDrawerOpen(false)}
    >
      <img src={logo || logoImg} alt={name} className="h-8 max-w-full shrink-0 object-contain" />
      <Typography.Text
        strong
        ellipsis={{ tooltip: name }}
        className={clsx(
          'text-lg transition-opacity duration-200',
          collapsed && !isMobile && 'opacity-0',
        )}
      >
        {name}
      </Typography.Text>
    </Link>
  )
}
