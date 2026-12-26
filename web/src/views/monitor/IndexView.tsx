import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import AlertRecordView from './AlertRecordView'
import AlertRuleView from './AlertRuleView'
import ChannelView from './ChannelView'
import SettingView from './SettingView'
import SystemView from './SystemView'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('system')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'system', label: $gettext('System') },
        { key: 'rule', label: $gettext('Alert Rules') },
        { key: 'record', label: $gettext('Alert Records') },
        { key: 'channel', label: $gettext('Notify Channels') },
        { key: 'setting', label: $gettext('Settings') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'system' && <SystemView />}
      {currentTab === 'rule' && <AlertRuleView />}
      {currentTab === 'record' && <AlertRecordView />}
      {currentTab === 'channel' && <ChannelView />}
      {currentTab === 'setting' && <SettingView />}
    </PageContainer>
  )
}
