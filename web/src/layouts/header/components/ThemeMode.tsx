import { MoonOutlined, SunOutlined } from '@ant-design/icons'
import { Button } from 'antd'

import { useThemeStore } from '@/stores'
import { $gettext } from '@/utils/gettext'

export default function ThemeMode() {
  const { darkMode, toggleDarkMode } = useThemeStore()

  return (
    <Button
      type="text"
      size="large"
      icon={darkMode ? <SunOutlined /> : <MoonOutlined />}
      title={$gettext('Switch Theme')}
      onClick={toggleDarkMode}
    />
  )
}
