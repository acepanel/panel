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
      className={clsx(
        'flex h-14 shrink-0 items-center gap-2',
        isMobile || !collapsed ? 'px-5' : 'justify-center px-3',
      )}
      onClick={() => setDrawerOpen(false)}
    >
      <img src={logo || logoImg} alt={name} className="h-8 max-w-full shrink-0 object-contain" />
      {(isMobile || !collapsed) && (
        <Typography.Text strong ellipsis={{ tooltip: name }} className="text-lg">
          {name}
        </Typography.Text>
      )}
    </Link>
  )
}
