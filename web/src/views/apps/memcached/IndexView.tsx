import { Flex } from 'antd'

import memcached from '@/api/apps/memcached'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import LoadStatusTable from '@/components/common/LoadStatusTable'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import MemcachedConfigTuneView from './MemcachedConfigTuneView'

const loadFormats = {
  pid: 'text',
  pointer_size: 'text',
  uptime: 'duration',
  time: 'timestamp',
  bytes: 'bytes',
  bytes_read: 'bytes',
  bytes_written: 'bytes',
  limit_maxbytes: 'bytes',
  hash_bytes: 'bytes',
  read_buf_bytes: 'bytes',
  read_buf_bytes_free: 'bytes',
  response_obj_bytes: 'bytes',
} as const

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('status')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'status', label: $gettext('Running Status') },
        { key: 'config', label: $gettext('Main Configuration') },
        { key: 'config-tune', label: $gettext('Parameter Tuning') },
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'status' && (
        <Flex vertical gap="medium">
          <ServiceStatus service="memcached" />
          <LoadStatusTable
            queryKey={['memcached', 'load']}
            fetch={memcached.load}
            formats={loadFormats}
          />
          <ServiceUsage service="memcached" />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={['memcached', 'config']}
          fetch={memcached.config}
          save={memcached.updateConfig}
          tip={$gettext(
            'This modifies the %{ name } main configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
            { name: 'Memcached' },
          )}
          restart
        />
      )}
      {currentTab === 'config-tune' && <MemcachedConfigTuneView />}
      {currentTab === 'logs' && <ClearableLog service="memcached" />}
    </PageContainer>
  )
}
