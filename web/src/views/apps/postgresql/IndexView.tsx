import { useQuery } from '@tanstack/react-query'
import { Flex, Segmented, Select } from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'

import postgresql from '@/api/apps/postgresql'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import LoadStatusTable from '@/components/common/LoadStatusTable'
import PasswordCard from '@/components/common/PasswordCard'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import LoadState from '@/components/system/LoadState'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext, $pgettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import PostgresqlConfigTuneView from './PostgresqlConfigTuneView'
import PostgresqlExtensionsView from './PostgresqlExtensionsView'
import PostgresqlMaintenanceView from './PostgresqlMaintenanceView'
import PostgresqlPerformanceView from './PostgresqlPerformanceView'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('status')
  // 放在标签页之外，切换标签时保留所选文件
  const [configFile, setConfigFile] = useState('main')
  const [log, setLog] = useState<LogSelection>({ source: 'service' })

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'status', label: $gettext('Running Status') },
        { key: 'config', label: $gettext('Main Configuration') },
        { key: 'config-tune', label: $gettext('Parameter Tuning') },
        { key: 'extensions', label: $pgettext('postgresql', 'Extensions') },
        { key: 'performance', label: $gettext('Performance') },
        { key: 'maintenance', label: $gettext('Maintenance') },
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'status' && (
        <Flex vertical gap="medium">
          <ServiceStatus service="postgresql" showReload />
          <PasswordCard
            queryKey={['postgresql', 'postgresPassword']}
            title={$gettext('Super Password')}
            tip={$gettext(
              'The "postgres" superuser password is used to manage the database system. Keep it safe!',
            )}
            fetch={postgresql.postgresPassword}
            save={postgresql.setPostgresPassword}
          />
          <LoadStatusTable
            queryKey={['postgresql', 'load']}
            fetch={postgresql.load}
            formats={{ 1: 'text' }}
          />
          <ServiceUsage service="postgresql" />
        </Flex>
      )}
      {currentTab === 'config' && <Config value={configFile} onChange={setConfigFile} />}
      {currentTab === 'config-tune' && <PostgresqlConfigTuneView />}
      {currentTab === 'extensions' && <PostgresqlExtensionsView />}
      {currentTab === 'performance' && <PostgresqlPerformanceView />}
      {currentTab === 'maintenance' && <PostgresqlMaintenanceView />}
      {currentTab === 'logs' && <Logs value={log} onChange={setLog} />}
    </PageContainer>
  )
}

interface ConfigProps {
  value: string
  onChange: (value: string) => void
}

function Config({ value, onChange }: ConfigProps) {
  const file =
    value === 'main'
      ? {
          queryKey: ['postgresql', 'config'],
          fetch: postgresql.config,
          save: postgresql.saveConfig,
          tip:
            $gettext(
              'This modifies the PostgreSQL main configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
            ) +
            ' ' +
            $gettext('Some parameters only take effect after restarting PostgreSQL.'),
        }
      : {
          queryKey: ['postgresql', 'userConfig'],
          fetch: postgresql.userConfig,
          save: postgresql.saveUserConfig,
          tip: $gettext(
            'This modifies the PostgreSQL user configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
          ),
        }

  return (
    <ConfigEditorPane {...file}>
      <Segmented
        options={[
          { label: $gettext('Main Configuration'), value: 'main' },
          { label: $gettext('User Configuration'), value: 'user' },
        ]}
        value={value}
        onChange={onChange}
      />
    </ConfigEditorPane>
  )
}

interface LogSelection {
  source: string
  /** 未选择时使用当天的日志 */
  path?: string
}

interface LogsProps {
  value: LogSelection
  onChange: (value: LogSelection) => void
}

function Logs({ value, onChange }: LogsProps) {
  const { data, error, refetch } = useQuery<string[] | null>({
    queryKey: ['postgresql', 'log'],
    queryFn: () => muteAlert(() => postgresql.log()),
  })
  const paths = data ?? []
  // 日志按星期轮转，如 postgresql-Mon.log
  const today = `postgresql-${dayjs().locale('en').format('ddd')}.log`
  const path = value.path ?? paths.find((item) => item.endsWith(today)) ?? paths.at(-1) ?? ''
  const isFile = value.source === 'file'

  const picker = (
    <Segmented
      options={[
        { label: $gettext('Runtime Logs'), value: 'service' },
        { label: $gettext('Application Logs'), value: 'file' },
      ]}
      value={value.source}
      onChange={(source) => onChange({ ...value, source })}
    />
  )

  if (isFile && data === undefined) {
    return (
      <Flex vertical gap="medium">
        <Flex>{picker}</Flex>
        <LoadState error={error} onRetry={refetch} />
      </Flex>
    )
  }
  return (
    <ClearableLog {...(isFile ? { path } : { service: 'postgresql' })}>
      {picker}
      {isFile && (
        <Select
          className="w-full md:w-60"
          options={paths.map((item) => ({ label: item.split('/').pop(), value: item }))}
          value={path}
          onChange={(path) => onChange({ ...value, path })}
        />
      )}
    </ClearableLog>
  )
}
