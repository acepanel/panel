import { Flex } from 'antd'

import type elasticsearch from '@/api/apps/elasticsearch'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import LoadStatusTable from '@/components/common/LoadStatusTable'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import ElasticSearchConfigTuneView from './ElasticSearchConfigTuneView'

interface ElasticSearchIndexProps {
  api: typeof elasticsearch
  name: 'ElasticSearch' | 'OpenSearch'
  service: 'elasticsearch' | 'opensearch'
}

export default function ElasticSearchIndex({ api, name, service }: ElasticSearchIndexProps) {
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
          <ServiceStatus service={service} />
          <LoadStatusTable
            queryKey={[service, 'load']}
            fetch={api.load}
            formats={{ 1: 'health' }}
          />
          <ServiceUsage service={service} />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={[service, 'config']}
          fetch={api.config}
          save={api.saveConfig}
          lang="yaml"
          tip={$gettext(
            'This modifies the %{ name } main configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
            { name },
          )}
          restart
        />
      )}
      {currentTab === 'config-tune' && <ElasticSearchConfigTuneView api={api} service={service} />}
      {currentTab === 'logs' && <ClearableLog service={service} />}
    </PageContainer>
  )
}
