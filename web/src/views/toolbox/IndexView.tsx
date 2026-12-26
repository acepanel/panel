import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import BenchmarkView from './BenchmarkView'
import DiskView from './DiskView'
import LogView from './LogView'
import MigrationView from './MigrationView'
import NetworkView from './NetworkView'
import PanelView from './PanelView'
import ProcessView from './ProcessView'
import SshView from './SshView'
import SystemView from './SystemView'
import WebHookView from './WebHookView'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('process')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'process', label: $gettext('Process') },
        { key: 'network', label: $gettext('Network') },
        { key: 'system', label: $gettext('System') },
        { key: 'ssh', label: 'SSH' },
        { key: 'disk', label: $gettext('Disk') },
        { key: 'log', label: $gettext('Log Clean') },
        { key: 'webhook', label: $gettext('WebHook') },
        { key: 'benchmark', label: $gettext('Benchmark') },
        { key: 'migration', label: $gettext('Migration') },
        { key: 'panel', label: $gettext('Panel') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'process' && <ProcessView />}
      {currentTab === 'network' && <NetworkView />}
      {currentTab === 'system' && <SystemView />}
      {currentTab === 'ssh' && <SshView />}
      {currentTab === 'disk' && <DiskView />}
      {currentTab === 'log' && <LogView />}
      {currentTab === 'webhook' && <WebHookView />}
      {currentTab === 'benchmark' && <BenchmarkView />}
      {currentTab === 'migration' && <MigrationView />}
      {currentTab === 'panel' && <PanelView />}
    </PageContainer>
  )
}
