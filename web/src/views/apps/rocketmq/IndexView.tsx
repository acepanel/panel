import { Flex, Segmented } from 'antd'
import { useState } from 'react'

import rocketmq from '@/api/apps/rocketmq'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import LoadStatusTable from '@/components/common/LoadStatusTable'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import RocketMQConfigTuneView from './RocketMQConfigTuneView'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('status')
  // 放在标签页之外，切换标签时保留所选日志
  const [logService, setLogService] = useState('rocketmq-namesrv')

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
          <ServiceStatus service="rocketmq-namesrv" title="NameServer" />
          <ServiceStatus service="rocketmq-broker" title="Broker" />
          <LoadStatusTable
            queryKey={['rocketmq', 'load']}
            // 前两项是服务的运行状态，上方已有
            fetch={() => rocketmq.load().then((items: any[]) => items.slice(2))}
            formats={{ 1: 'copyable', 2: 'copyable' }}
          />
          <ServiceUsage service="rocketmq-namesrv" title="NameServer" />
          <ServiceUsage service="rocketmq-broker" title="Broker" />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={['rocketmq', 'config']}
          fetch={rocketmq.config}
          save={rocketmq.saveConfig}
          tip={$gettext(
            'This modifies the RocketMQ broker configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
          )}
          restart
        />
      )}
      {currentTab === 'config-tune' && <RocketMQConfigTuneView />}
      {currentTab === 'logs' && (
        <ClearableLog service={logService}>
          <Segmented
            options={[
              { label: 'NameServer', value: 'rocketmq-namesrv' },
              { label: 'Broker', value: 'rocketmq-broker' },
            ]}
            value={logService}
            onChange={setLogService}
          />
        </ClearableLog>
      )}
    </PageContainer>
  )
}
