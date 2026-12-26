import { Flex } from 'antd'

import kafka from '@/api/apps/kafka'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import LoadStatusTable from '@/components/common/LoadStatusTable'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import KafkaConfigTuneView from './KafkaConfigTuneView'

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
          <ServiceStatus service="kafka" />
          <LoadStatusTable
            queryKey={['kafka', 'load']}
            fetch={kafka.load}
            formats={{ 0: 'text', 1: 'copyable', 2: 'copyable', 5: 'bytes' }}
          />
          <ServiceUsage service="kafka" />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={['kafka', 'config']}
          fetch={kafka.config}
          save={kafka.saveConfig}
          tip={$gettext(
            'This modifies the Kafka main configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
          )}
          restart
        />
      )}
      {currentTab === 'config-tune' && <KafkaConfigTuneView />}
      {currentTab === 'logs' && <ClearableLog service="kafka" />}
    </PageContainer>
  )
}
