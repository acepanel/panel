import { Flex } from 'antd'

import clickhouse from '@/api/apps/clickhouse'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import LoadStatusTable from '@/components/common/LoadStatusTable'
import PasswordCard from '@/components/common/PasswordCard'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import ClickHouseConfigTuneView from './ClickHouseConfigTuneView'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('status')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'status', label: $gettext('Running Status') },
        { key: 'config', label: $gettext('Main Configuration') },
        { key: 'config-tune', label: $gettext('Parameter Tuning') },
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'status' && (
        <Flex vertical gap="medium">
          <ServiceStatus service="clickhouse-server" />
          <PasswordCard
            queryKey={['clickhouse', 'defaultPassword']}
            title={$gettext('Default User Password')}
            tip={$gettext(
              'The ClickHouse default user password is used to access the database. Keep it safe!',
            )}
            fetch={clickhouse.defaultPassword}
            save={clickhouse.setDefaultPassword}
            restart
          />
          <LoadStatusTable
            queryKey={['clickhouse', 'load']}
            fetch={clickhouse.load}
            formats={{ 1: 'duration', 3: 'bytes' }}
          />
          <ServiceUsage service="clickhouse-server" />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={['clickhouse', 'config']}
          fetch={clickhouse.config}
          save={clickhouse.saveConfig}
          tip={$gettext(
            'This modifies the ClickHouse configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
          )}
          lang="yaml"
          restart
        />
      )}
      {currentTab === 'config-tune' && <ClickHouseConfigTuneView />}
      {currentTab === 'logs' && <ClearableLog service="clickhouse-server" />}
    </PageContainer>
  )
}
