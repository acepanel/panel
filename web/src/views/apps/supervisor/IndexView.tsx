import { useQuery } from '@tanstack/react-query'
import { Flex, Segmented } from 'antd'
import { useState } from 'react'

import supervisor from '@/api/apps/supervisor'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import ServiceStatus from '@/components/common/ServiceStatus'
import LoadState from '@/components/system/LoadState'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import ProcessesView from './ProcessesView'

const daemonLogPath = '/var/log/supervisor/supervisord.log'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('processes')
  // 放在标签页之外，切换标签时保留所选日志
  const [logSource, setLogSource] = useState('service')
  const {
    data: serviceName,
    error,
    refetch,
  } = useQuery({
    queryKey: ['supervisor', 'service'],
    queryFn: () => muteAlert(() => supervisor.service()),
  })
  const fallback = <LoadState error={error} onRetry={refetch} />

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'processes', label: $gettext('Process Management') },
        { key: 'config', label: $gettext('Main Configuration') },
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'processes' &&
        (serviceName ? (
          <Flex vertical gap="medium">
            <ServiceStatus service={serviceName} />
            <ProcessesView service={serviceName} />
          </Flex>
        ) : (
          fallback
        ))}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={['supervisor', 'config']}
          fetch={supervisor.config}
          save={supervisor.saveConfig}
          tip={$gettext(
            'This modifies the Supervisor main configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
          )}
          restart
        />
      )}
      {currentTab === 'logs' &&
        (serviceName ? (
          <ClearableLog
            {...(logSource === 'daemon' ? { path: daemonLogPath } : { service: serviceName })}
          >
            <Segmented
              options={[
                { label: $gettext('Runtime Logs'), value: 'service' },
                { label: $gettext('Daemon Logs'), value: 'daemon' },
              ]}
              value={logSource}
              onChange={setLogSource}
            />
          </ClearableLog>
        ) : (
          fallback
        ))}
    </PageContainer>
  )
}
