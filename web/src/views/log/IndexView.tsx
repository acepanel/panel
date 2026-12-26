import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import DatabaseLog from './DatabaseLog'
import HttpLog from './HttpLog'
import OperationLog from './OperationLog'
import SSHLog from './SSHLog'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('operation')

  return (
    <PageContainer
      flex
      tabs={[
        { key: 'operation', label: $gettext('Operation Log') },
        { key: 'database', label: $gettext('Database Log') },
        { key: 'http', label: $gettext('HTTP Log') },
        { key: 'ssh', label: $gettext('SSH Log') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'operation' && <OperationLog />}
      {currentTab === 'database' && <DatabaseLog />}
      {currentTab === 'http' && <HttpLog />}
      {currentTab === 'ssh' && <SSHLog />}
    </PageContainer>
  )
}
