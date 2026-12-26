import { useQuery } from '@tanstack/react-query'
import type { ComponentType } from 'react'

import database from '@/api/panel/database'
import LoadState from '@/components/system/LoadState'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { DATABASE_TYPES, databaseFeatures } from '@/utils/database'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import DatabaseList from './DatabaseList'
import ElasticsearchDataView from './ElasticsearchDataView'
import RedisDataView from './RedisDataView'
import ServerList from './ServerList'
import UserList from './UserList'

// 没有库列表、只浏览数据的类型
const dataViews: Record<string, ComponentType<{ servers: any[] }>> = {
  redis: RedisDataView,
  elasticsearch: ElasticsearchDataView,
}

export default function IndexView() {
  const [tab, setTab] = usePageTab('')
  const { data, error, refetch } = useQuery({
    queryKey: ['database', 'serverList', 1, 10000],
    queryFn: () => muteAlert(() => database.serverList(1, 10000)),
  })

  const servers: any[] = data?.items ?? []
  const types = DATABASE_TYPES.filter(
    (type) =>
      servers.some((server) => server.type === type) &&
      (databaseFeatures(type).databases || type in dataViews),
  )
  // 未选过或所在类型已没有服务器时显示首个类型
  const firstTab = data ? (types[0] ?? 'server') : ''
  const currentTab = ['user', 'server', ...types].includes(tab) ? tab : firstTab
  const currentServers = servers.filter((server) => server.type === currentTab)
  const DataView = dataViews[currentTab]

  return (
    <PageContainer
      showFooter
      tabs={[
        ...types.map((type) => ({ key: type, label: databaseFeatures(type).label })),
        { key: 'user', label: $gettext('User') },
        { key: 'server', label: $gettext('Server') },
      ]}
      activeTab={currentTab}
      onTabChange={setTab}
    >
      {data ? (
        <>
          {databaseFeatures(currentTab).databases && (
            <DatabaseList key={currentTab} type={currentTab} servers={currentServers} />
          )}
          {DataView && <DataView servers={currentServers} />}
          {currentTab === 'user' && <UserList servers={servers} />}
          {currentTab === 'server' && <ServerList servers={servers} />}
        </>
      ) : (
        <LoadState error={error} onRetry={refetch} />
      )}
    </PageContainer>
  )
}
