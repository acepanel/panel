import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import { databaseTypes, useBackupTypes } from './hooks/useBackupSources'
import ListView from './ListView'
import StorageView from './StorageView'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('website')
  const installed = useBackupTypes()

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'website', label: $gettext('Website') },
        ...databaseTypes
          .filter(({ name }) => installed.has(name))
          .map(({ name, label }) => ({ key: name, label })),
        { key: 'storage', label: $gettext('Storage') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'storage' ? <StorageView /> : <ListView key={currentTab} type={currentTab} />}
    </PageContainer>
  )
}
