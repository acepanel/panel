import { Flex } from 'antd'
import { useState } from 'react'

import type mysql from '@/api/apps/mysql'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import LoadStatusTable from '@/components/common/LoadStatusTable'
import PasswordCard from '@/components/common/PasswordCard'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import ServiceLogs from '../ServiceLogs'
import MysqlConfigTuneView from './MysqlConfigTuneView'
import MysqlMaintenanceView from './MysqlMaintenanceView'
import MysqlPerformanceView from './MysqlPerformanceView'

interface MysqlIndexProps {
  api: typeof mysql
  name: string
  slug: string
}

export default function MysqlIndex({ api, name, slug }: MysqlIndexProps) {
  const [currentTab, setCurrentTab] = usePageTab('status')
  // 放在标签页之外，切换标签时保留所选日志
  const [isSlowLog, setIsSlowLog] = useState(false)

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'status', label: $gettext('Running Status') },
        { key: 'config', label: $gettext('Main Configuration') },
        { key: 'config-tune', label: $gettext('Parameter Tuning') },
        { key: 'performance', label: $gettext('Performance') },
        { key: 'maintenance', label: $gettext('Maintenance') },
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'status' && (
        <Flex vertical gap="medium">
          <ServiceStatus service="mysqld" />
          <PasswordCard
            queryKey={[slug, 'rootPassword']}
            title={$gettext('Root Password')}
            tip={$gettext(
              'The "root" user password is used to manage the database system. Keep it safe!',
            )}
            fetch={api.rootPassword}
            save={api.setRootPassword}
          />
          <LoadStatusTable queryKey={[slug, 'load']} fetch={api.load} formats={{ 0: 'duration' }} />
          <ServiceUsage service="mysqld" />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={[slug, 'config']}
          fetch={api.config}
          save={api.saveConfig}
          tip={$gettext(
            'This modifies the %{ name } main configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
            { name },
          )}
          restart
        />
      )}
      {currentTab === 'config-tune' && <MysqlConfigTuneView api={api} slug={slug} />}
      {currentTab === 'performance' && <MysqlPerformanceView api={api} slug={slug} />}
      {currentTab === 'maintenance' && (
        <MysqlMaintenanceView api={api} slug={slug} onOpenConfig={() => setCurrentTab('config')} />
      )}
      {currentTab === 'logs' && (
        <ServiceLogs
          service="mysqld"
          fileLabel={$gettext('Slow Query Log')}
          queryKey={[slug, 'slowLog']}
          fetchPath={api.slowLog}
          isFile={isSlowLog}
          onFileChange={setIsSlowLog}
        />
      )}
    </PageContainer>
  )
}
