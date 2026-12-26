import { Flex } from 'antd'
import { useState } from 'react'

import type redis from '@/api/apps/redis'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import LoadStatusTable from '@/components/common/LoadStatusTable'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import RedisConfigTuneView from './RedisConfigTuneView'
import RedisPerformanceView from './RedisPerformanceView'

interface RedisIndexProps {
  api: typeof redis
  name: string
  service: string
}

export default function RedisIndex({ api, name, service }: RedisIndexProps) {
  const [currentTab, setCurrentTab] = usePageTab('status')
  const [tuneGroup, setTuneGroup] = useState<string>()

  const handleTabChange = (key: string) => {
    setTuneGroup(undefined)
    setCurrentTab(key)
  }

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'status', label: $gettext('Running Status') },
        { key: 'config', label: $gettext('Main Configuration') },
        { key: 'config-tune', label: $gettext('Parameter Tuning') },
        { key: 'performance', label: $gettext('Performance') },
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={handleTabChange}
    >
      {currentTab === 'status' && (
        <Flex vertical gap="medium">
          <ServiceStatus service={service} />
          <LoadStatusTable queryKey={[service, 'load']} fetch={api.load} formats={{ 0: 'text' }} />
          <ServiceUsage service={service} />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={[service, 'config']}
          fetch={api.config}
          save={api.saveConfig}
          tip={$gettext(
            'This modifies the %{ name } main configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
            { name },
          )}
          restart
        />
      )}
      {currentTab === 'config-tune' && (
        <RedisConfigTuneView api={api} service={service} defaultGroup={tuneGroup} />
      )}
      {currentTab === 'performance' && (
        <RedisPerformanceView
          api={api}
          service={service}
          onOpenTune={() => {
            setTuneGroup('memory')
            setCurrentTab('config-tune')
          }}
        />
      )}
      {currentTab === 'logs' && <ClearableLog service={service} />}
    </PageContainer>
  )
}
