import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import ComposeView from './ComposeView'
import ContainerView from './ContainerView'
import ImageView from './ImageView'
import NetworkView from './NetworkView'
import VolumeView from './VolumeView'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('container')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'container', label: $gettext('Containers') },
        { key: 'compose', label: $gettext('Compose') },
        { key: 'image', label: $gettext('Images') },
        { key: 'network', label: $gettext('Networks') },
        { key: 'volume', label: $gettext('Volumes') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'container' && <ContainerView />}
      {currentTab === 'compose' && <ComposeView />}
      {currentTab === 'image' && <ImageView />}
      {currentTab === 'network' && <NetworkView />}
      {currentTab === 'volume' && <VolumeView />}
    </PageContainer>
  )
}
