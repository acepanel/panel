import { Flex } from 'antd'

import codeserver from '@/api/apps/codeserver'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('status')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'status', label: $gettext('Running Status') },
        { key: 'config', label: $gettext('Main Configuration') },
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'status' && (
        <Flex vertical gap="medium">
          <ServiceStatus service="code-server" />
          <ServiceUsage service="code-server" />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={['codeserver', 'config']}
          fetch={codeserver.config}
          save={codeserver.saveConfig}
          lang="yaml"
          tip={$gettext(
            'This modifies the Code Server configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
          )}
          restart
        />
      )}
      {currentTab === 'logs' && <ClearableLog service="code-server" />}
    </PageContainer>
  )
}
