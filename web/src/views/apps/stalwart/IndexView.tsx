import { useQuery } from '@tanstack/react-query'
import { Empty, Flex } from 'antd'

import stalwart from '@/api/apps/stalwart'
import ClearableLog from '@/components/common/ClearableLog'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import LoadState from '@/components/system/LoadState'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import AccountView from './AccountView'
import DomainView from './DomainView'
import QueueView from './QueueView'
import SettingView from './SettingView'
import StatusView from './StatusView'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('status')
  const {
    data: status,
    error,
    refetch,
  } = useQuery({
    // 第二段写 load，服务启停后随负载状态一起重取
    queryKey: ['stalwart', 'load'],
    queryFn: () => muteAlert(() => stalwart.status()),
    // 刚启动时管理接口未就绪，概览不全。限制次数，避免密码不符时反复认证失败
    refetchInterval: ({ state: { data, dataUpdateCount } }) =>
      data?.initialized && data.running && !data.proxy_domains && dataUpdateCount < 5 && 2000,
  })

  const handleTab = (key: string) => {
    setCurrentTab(key)
    // 其它标签的改动和服务重启都会影响状态
    if (key === 'status') void refetch()
  }

  const fallback = <LoadState error={error} onRetry={refetch} />

  const renderLog = () => {
    if (!status) return fallback
    if (status.log_path) return <ClearableLog path={status.log_path} />
    return <Empty description={$gettext('The mail server has not written any log yet')} />
  }

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'status', label: $gettext('Running Status') },
        ...(status?.initialized !== false
          ? [
              { key: 'domains', label: $gettext('Domains') },
              { key: 'accounts', label: $gettext('Mailboxes') },
              { key: 'queue', label: $gettext('Mail Queue') },
              { key: 'settings', label: $gettext('Settings') },
            ]
          : []),
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={handleTab}
    >
      {currentTab === 'status' && (
        <Flex vertical gap="medium">
          <ServiceStatus service="stalwart" />
          {status ? <StatusView status={status} /> : fallback}
          <ServiceUsage service="stalwart" />
        </Flex>
      )}
      {currentTab === 'domains' && <DomainView />}
      {currentTab === 'accounts' && <AccountView />}
      {currentTab === 'queue' && <QueueView />}
      {currentTab === 'settings' && <SettingView />}
      {currentTab === 'logs' && renderLog()}
    </PageContainer>
  )
}
