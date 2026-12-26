import { ReloadOutlined } from '@ant-design/icons'
import { Button } from 'antd'

import { $gettext } from '@/utils/gettext'

interface RefreshButtonProps {
  loading: boolean
  onClick: () => unknown
}

/** 工具栏里的刷新图标按钮 */
export default function RefreshButton({ loading, onClick }: RefreshButtonProps) {
  return (
    <Button
      className="shrink-0"
      icon={<ReloadOutlined />}
      title={$gettext('Refresh')}
      aria-label={$gettext('Refresh')}
      loading={loading}
      onClick={() => onClick()}
    />
  )
}
