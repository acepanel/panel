import { Flex } from 'antd'

import docker from '@/api/apps/docker'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import { confirmRestart } from './confirmRestart'
import DockerConfigTuneView from './DockerConfigTuneView'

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
          <ServiceStatus service="docker" />
          <ServiceUsage service="docker" />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={['docker', 'config']}
          fetch={docker.config}
          save={docker.updateConfig}
          onBeforeSave={confirmRestart}
          lang="json"
          tip={$gettext('This modifies the Docker configuration file (/etc/docker/daemon.json)')}
          restart
        />
      )}
      {currentTab === 'config-tune' && <DockerConfigTuneView />}
      {currentTab === 'logs' && <ClearableLog service="docker" />}
    </PageContainer>
  )
}
