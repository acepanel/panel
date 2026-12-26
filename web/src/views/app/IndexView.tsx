import { CloudSyncOutlined } from '@ant-design/icons'

import app from '@/api/panel/app'
import AppButton from '@/components/system/AppButton'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { useResponsive } from '@/hooks/useResponsive'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import AppView from './AppView'
import EnvironmentView from './EnvironmentView'
import InstalledView from './InstalledView'
import TemplateView from './TemplateView'

export default function IndexView() {
  const [tab, setTab] = usePageTab('installed')
  const { isMobile } = useResponsive()

  const handleUpdateCache = async () => {
    await app.updateCache()
    for (const module of ['app', 'environment', 'template']) {
      void queryClient.invalidateQueries({ queryKey: [module] })
    }
    message.success($gettext('Cache updated successfully'))
  }

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'installed', label: $gettext('Installed') },
        { key: 'app', label: $gettext('Native App') },
        { key: 'environment', label: $gettext('Operating Environment') },
        { key: 'template', label: $gettext('Container Template') },
      ]}
      activeTab={tab}
      onTabChange={setTab}
      tabExtra={
        <AppButton
          icon={<CloudSyncOutlined />}
          title={$gettext('Update Cache')}
          aria-label={$gettext('Update Cache')}
          onClick={handleUpdateCache}
        >
          {!isMobile && $gettext('Update Cache')}
        </AppButton>
      }
    >
      {tab === 'installed' && <InstalledView onBrowse={() => setTab('app')} />}
      {tab === 'app' && <AppView />}
      {tab === 'environment' && <EnvironmentView />}
      {tab === 'template' && <TemplateView />}
    </PageContainer>
  )
}
