import { PushpinOutlined } from '@ant-design/icons'
import { useLocation, useNavigate } from 'react-router'

import SessionTabs from '@/components/system/SessionTabs'
import { translateTitle } from '@/locales/menu'
import { useTabStore } from '@/stores'

import ContextMenu from './components/ContextMenu'

export default function IndexView() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { tabs, removeTab } = useTabStore()

  return (
    <SessionTabs
      hideAdd
      className="w-0 flex-1"
      activeKey={pathname}
      items={tabs.map(({ path, title, keepAlive }) => ({
        key: path,
        label: translateTitle(title),
        icon: keepAlive && <PushpinOutlined />,
        closable: tabs.length > 1,
      }))}
      onChange={(path) => navigate(path)}
      onEdit={(path) => void removeTab(path as string)}
      renderTabBar={(props, DefaultTabBar) => (
        <DefaultTabBar {...props}>
          {(node) => (
            <ContextMenu key={node.key} path={node.key!}>
              {node}
            </ContextMenu>
          )}
        </DefaultTabBar>
      )}
    />
  )
}
