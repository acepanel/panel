import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import CronView from './CronView'
import TaskView from './TaskView'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('cron')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'cron', label: $gettext('Scheduled Tasks') },
        { key: 'task', label: $gettext('Panel Tasks') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'cron' && <CronView />}
      {currentTab === 'task' && <TaskView />}
    </PageContainer>
  )
}
