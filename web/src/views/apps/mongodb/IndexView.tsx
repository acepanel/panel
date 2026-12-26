import { Flex } from 'antd'

import mongodb from '@/api/apps/mongodb'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import LoadStatusTable from '@/components/common/LoadStatusTable'
import PasswordCard from '@/components/common/PasswordCard'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import MongoDBConfigTuneView from './MongoDBConfigTuneView'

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
          <ServiceStatus service="mongod" />
          <PasswordCard
            queryKey={['mongodb', 'adminPassword']}
            title={$gettext('Admin Password')}
            tip={$gettext(
              'The MongoDB admin password is used to manage the database. Keep it safe!',
            )}
            fetch={mongodb.adminPassword}
            save={mongodb.setAdminPassword}
          />
          <LoadStatusTable
            queryKey={['mongodb', 'load']}
            fetch={mongodb.load}
            formats={{ 1: 'duration', 8: 'megabytes' }}
          />
          <ServiceUsage service="mongod" />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={['mongodb', 'config']}
          fetch={mongodb.config}
          save={mongodb.saveConfig}
          tip={$gettext(
            'This modifies the MongoDB configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
          )}
          lang="yaml"
          restart
        />
      )}
      {currentTab === 'config-tune' && <MongoDBConfigTuneView />}
      {currentTab === 'logs' && <ClearableLog service="mongod" />}
    </PageContainer>
  )
}
