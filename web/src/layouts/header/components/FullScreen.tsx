import { FullscreenExitOutlined, FullscreenOutlined } from '@ant-design/icons'
import { useFullscreen } from 'ahooks'
import { Button } from 'antd'

import { $gettext } from '@/utils/gettext'

export default function FullScreen() {
  const [isFullscreen, { toggleFullscreen }] = useFullscreen(document.documentElement)

  return (
    <Button
      type="text"
      size="large"
      icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
      title={$gettext('Fullscreen Display')}
      onClick={toggleFullscreen}
    />
  )
}
