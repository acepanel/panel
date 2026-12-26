import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import ListView from './ListView'
import { typeLabels } from './shared'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('all')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'all', label: $gettext('All') },
        ...Object.entries(typeLabels()).map(([key, label]) => ({ key, label })),
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      <ListView key={currentTab} type={currentTab} />
    </PageContainer>
  )
}
