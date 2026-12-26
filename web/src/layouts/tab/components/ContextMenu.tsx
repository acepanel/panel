import {
  CloseOutlined,
  ColumnWidthOutlined,
  PushpinOutlined,
  ReloadOutlined,
  VerticalLeftOutlined,
  VerticalRightOutlined,
} from '@ant-design/icons'
import { Dropdown } from 'antd'
import type { ReactElement } from 'react'
import { useLocation } from 'react-router'

import { useTabStore } from '@/stores'
import { $gettext } from '@/utils/gettext'

interface Props {
  path: string
  /** 右键触发菜单的标签 */
  children: ReactElement
}

export default function ContextMenu({ path, children }: Props) {
  const { pathname } = useLocation()
  const { tabs, reloadTab, pinTab, removeTab, removeOther, removeLeft, removeRight } = useTabStore()
  const index = tabs.findIndex((tab) => tab.path === path)
  const pinned = tabs[index]?.keepAlive
  const single = tabs.length <= 1

  return (
    <Dropdown
      trigger={['contextMenu']}
      menu={{
        items: [
          {
            key: 'close',
            label: $gettext('Close'),
            icon: <CloseOutlined />,
            disabled: single,
            onClick: () => removeTab(path),
          },
          {
            key: 'reload',
            label: $gettext('Reload'),
            icon: <ReloadOutlined />,
            disabled: path !== pathname,
            onClick: reloadTab,
          },
          {
            key: 'pin',
            label: pinned ? $gettext('Unpin') : $gettext('Pin'),
            icon: <PushpinOutlined />,
            onClick: () => pinTab(path, !pinned),
          },
          {
            key: 'close-other',
            label: $gettext('Close Others'),
            icon: <ColumnWidthOutlined />,
            disabled: single,
            onClick: () => removeOther(path),
          },
          {
            key: 'close-left',
            label: $gettext('Close Left'),
            icon: <VerticalRightOutlined />,
            disabled: index === 0,
            onClick: () => removeLeft(path),
          },
          {
            key: 'close-right',
            label: $gettext('Close Right'),
            icon: <VerticalLeftOutlined />,
            disabled: index === tabs.length - 1,
            onClick: () => removeRight(path),
          },
        ],
      }}
    >
      {children}
    </Dropdown>
  )
}
