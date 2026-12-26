import { MoonOutlined, SunOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import type { MouseEvent } from 'react'
import { flushSync } from 'react-dom'

import { useThemeStore } from '@/stores'
import { $gettext } from '@/utils/gettext'

export default function ThemeMode() {
  const { darkMode, toggleDarkMode } = useThemeStore()

  const handleClick = ({ currentTarget }: MouseEvent<HTMLElement>) => {
    // 旧版浏览器不支持，直接切换
    if (!document.startViewTransition) return toggleDarkMode()
    const { x, y, width, height } = currentTarget.getBoundingClientRect()
    document.documentElement.style.setProperty(
      '--theme-origin',
      `${x + width / 2}px ${y + height / 2}px`,
    )
    document.startViewTransition(() => flushSync(toggleDarkMode))
  }

  return (
    <Button
      type="text"
      size="large"
      icon={darkMode ? <SunOutlined /> : <MoonOutlined />}
      title={$gettext('Switch Theme')}
      onClick={handleClick}
    />
  )
}
