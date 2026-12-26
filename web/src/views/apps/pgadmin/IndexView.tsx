import { useQuery } from '@tanstack/react-query'
import { Card, Flex, Input, Typography } from 'antd'

import pgadmin from '@/api/apps/pgadmin'
import AppCertCard from '@/components/common/AppCertCard'
import ClearableLog from '@/components/common/ClearableLog'
import PasswordInput from '@/components/common/PasswordInput'
import PortField from '@/components/common/PortField'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import FormSection from '@/components/system/FormSection'
import InfoList from '@/components/system/InfoList'
import LoadState from '@/components/system/LoadState'
import PageContainer from '@/components/system/PageContainer'
import SaveField from '@/components/system/SaveField'
import { usePageTab } from '@/hooks/usePageTab'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { localUrl } from '@/utils/navigation'
import { queryClient } from '@/utils/query'
import { PgAdminButton } from '@/views/database/QuickOpenButtons'

const infoKey = ['pgadmin', 'info']

const useInfo = () =>
  useQuery({ queryKey: infoKey, queryFn: () => muteAlert(() => pgadmin.info()) })

const refreshInfo = () => {
  void queryClient.invalidateQueries({ queryKey: ['systemctl', 'status', 'pgadmin'] })
  return queryClient.invalidateQueries({ queryKey: infoKey })
}

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('status')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'status', label: $gettext('Running Status') },
        { key: 'settings', label: $gettext('Settings') },
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'status' && (
        <Flex vertical gap="medium">
          <ServiceStatus service="pgadmin" />
          <AccessCard />
          <ServiceUsage service="pgadmin" />
        </Flex>
      )}
      {currentTab === 'settings' && <Settings />}
      {currentTab === 'logs' && <ClearableLog service="pgadmin" />}
    </PageContainer>
  )
}

function AccessCard() {
  const { data: info, error, refetch } = useInfo()

  const renderInfo = () => {
    if (!info) return <LoadState error={error} onRetry={refetch} />
    const url = localUrl(info)
    return (
      <Flex vertical gap="medium">
        <InfoList
          items={[
            [
              'URL',
              <Typography.Link key="url" copyable href={url} target="_blank">
                {url}
              </Typography.Link>,
            ],
            [
              $gettext('Login Email'),
              <Typography.Text key="email" copyable>
                {info.email}
              </Typography.Text>,
            ],
            [
              $gettext('Login Password'),
              <Typography.Text key="password" copyable>
                {info.password}
              </Typography.Text>,
            ],
          ]}
        />
        <Typography.Text type="secondary">
          {$gettext(
            'If the password has been changed in pgAdmin, the actual password shall prevail.',
          )}
        </Typography.Text>
      </Flex>
    )
  }

  return (
    <Card title={$gettext('Access Information')} extra={<PgAdminButton />}>
      {renderInfo()}
    </Card>
  )
}

function Settings() {
  const { data: info, error, refetch } = useInfo()
  if (!info) return <LoadState error={error} onRetry={refetch} />

  const handleUsername = async (email: string) => {
    await pgadmin.updateUsername(email)
    message.success($gettext('Saved successfully'))
    await refreshInfo()
  }

  const handlePassword = async (password: string) => {
    await pgadmin.resetPassword(password)
    message.success($gettext('Password reset successfully'))
    await refreshInfo()
  }

  return (
    <Flex vertical gap="medium">
      <FormSection title={$gettext('Basic Settings')}>
        <PortField
          saved={info.port}
          tip={$gettext('Modify pgAdmin access port')}
          save={pgadmin.port}
          onSaved={refreshInfo}
          restart
        />
        <SaveField
          label={$gettext('Login Email')}
          rules={[{ required: true, type: 'email' }]}
          extra={$gettext(
            'Modify the login email of the pgAdmin administrator account, server configurations will be migrated automatically',
          )}
          saved={info.email}
          onSave={handleUsername}
        >
          <Input autoComplete="off" />
        </SaveField>
        <SaveField
          label={$gettext('Login Password')}
          extra={$gettext('Reset the login password of the pgAdmin administrator account')}
          saved=""
          resetOnSave
          okText={$gettext('Reset')}
          onSave={handlePassword}
        >
          <PasswordInput placeholder={$gettext('New password')} />
        </SaveField>
      </FormSection>
      <AppCertCard
        queryKey={['pgadmin', 'cert']}
        fetch={pgadmin.cert}
        save={pgadmin.updateCert}
        onSaved={refreshInfo}
      />
    </Flex>
  )
}
