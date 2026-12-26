import { useQuery } from '@tanstack/react-query'
import { Flex, Form, Typography } from 'antd'

import phpmyadmin from '@/api/apps/phpmyadmin'
import database from '@/api/panel/database'
import home from '@/api/panel/home'
import AppCertCard from '@/components/common/AppCertCard'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import PortField from '@/components/common/PortField'
import FormSection from '@/components/system/FormSection'
import LoadState from '@/components/system/LoadState'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { localUrl } from '@/utils/navigation'
import { queryClient } from '@/utils/query'
import { webserverFeatures } from '@/utils/webserver'
import { PhpMyAdminButton } from '@/views/database/QuickOpenButtons'

const infoKey = ['phpmyadmin', 'info']

const refreshInfo = () => queryClient.invalidateQueries({ queryKey: infoKey })

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('status')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'status', label: $gettext('Status') },
        { key: 'config', label: $gettext('Main Configuration') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'status' && <Status />}
      {currentTab === 'config' && <Config />}
    </PageContainer>
  )
}

function Config() {
  const { data: environment } = useQuery({
    queryKey: ['home', 'installedEnvironment'],
    queryFn: () => home.installedEnvironment(),
  })

  return (
    <ConfigEditorPane
      queryKey={['phpmyadmin', 'config']}
      fetch={phpmyadmin.config}
      save={phpmyadmin.updateConfig}
      lang={webserverFeatures(environment?.webserver).lang}
      tip={$gettext(
        'This modifies the web server configuration file for phpMyAdmin. If you do not understand the meaning of each parameter, please do not modify it randomly!',
      )}
    />
  )
}

function Status() {
  const { data, error, refetch } = useQuery({
    queryKey: infoKey,
    queryFn: () => muteAlert(() => phpmyadmin.info()),
  })
  const { data: servers } = useQuery({
    queryKey: ['database', 'serverList', 1, 10000],
    queryFn: () => database.serverList(1, 10000),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />

  const mysqlServers = (servers?.items ?? []).filter(({ type }: any) => type === 'mysql')
  const url = localUrl(data, data.path)

  return (
    <Flex vertical gap="medium">
      <FormSection
        title={$gettext('Access Information')}
        extra={mysqlServers.length > 0 && <PhpMyAdminButton servers={mysqlServers} />}
      >
        <Form.Item layout="vertical" label="URL">
          <Flex align="center" className="min-h-8">
            <Typography.Link copyable href={url} target="_blank" className="break-all">
              {url}
            </Typography.Link>
          </Flex>
        </Form.Item>
        <PortField
          saved={data.port}
          tip={$gettext('Modify phpMyAdmin access port')}
          save={phpmyadmin.port}
          onSaved={refreshInfo}
        />
      </FormSection>
      <AppCertCard
        queryKey={['phpmyadmin', 'cert']}
        fetch={phpmyadmin.cert}
        save={phpmyadmin.updateCert}
        onSaved={refreshInfo}
      />
    </Flex>
  )
}
