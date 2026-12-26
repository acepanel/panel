import { Flex } from 'antd'

import rsync from '@/api/apps/rsync'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import ServiceStatus from '@/components/common/ServiceStatus'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import ModulesView from './ModulesView'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('modules')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'modules', label: $gettext('Module Management') },
        { key: 'config', label: $gettext('Main Configuration') },
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'modules' && (
        <Flex vertical gap="medium">
          <ServiceStatus service="rsyncd" />
          <ModulesView />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={['rsync', 'config']}
          fetch={rsync.config}
          save={rsync.saveConfig}
          tip={$gettext(
            'This modifies the Rsync main configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
          )}
          restart
        />
      )}
      {currentTab === 'logs' && <ClearableLog service="rsyncd" />}
    </PageContainer>
  )
}
