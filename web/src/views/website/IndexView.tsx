import { Skeleton } from 'antd'
import { lazy, Suspense, useState } from 'react'

import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import ListView from './ListView'
import SettingView from './SettingView'

// 图表体积大，切到统计时才加载
const StatsView = lazy(() => import('./StatsView'))

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('list')
  const [type, setType] = useState('all')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'list', label: $gettext('Website') },
        { key: 'stats', label: $gettext('Stats') },
        { key: 'setting', label: $gettext('Settings') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'list' && <ListView type={type} onTypeChange={setType} />}
      {currentTab === 'stats' && (
        <Suspense fallback={<Skeleton active />}>
          <StatsView />
        </Suspense>
      )}
      {currentTab === 'setting' && <SettingView />}
    </PageContainer>
  )
}
