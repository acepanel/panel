import { useQuery } from '@tanstack/react-query'
import { Badge, Flex, Form, Input, Segmented, Skeleton } from 'antd'
import { useState } from 'react'

import frp from '@/api/apps/frp'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import FormSection from '@/components/system/FormSection'
import LoadState from '@/components/system/LoadState'
import PageContainer from '@/components/system/PageContainer'
import SubmitButton from '@/components/system/SubmitButton'
import { useDraftForm } from '@/hooks/useDraftForm'
import { usePageTab } from '@/hooks/usePageTab'
import { useResponsive } from '@/hooks/useResponsive'
import { useServiceRunning } from '@/hooks/useServiceRunning'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import FrpcConfigTuneView from './FrpcConfigTuneView'
import FrpProxyView from './FrpProxyView'
import FrpsConfigTuneView from './FrpsConfigTuneView'
import FrpVisitorView from './FrpVisitorView'

type Service = 'frps' | 'frpc'

export default function IndexView() {
  const server = useServiceRunning('frps')
  const client = useServiceRunning('frpc')

  if (server.isPending || client.isPending) {
    return (
      <PageContainer showFooter>
        <Skeleton active />
      </PageContainer>
    )
  }

  return <FrpPage defaultService={client.data && !server.data ? 'frpc' : 'frps'} />
}

/** defaultService 只在打开时生效，之后启停服务不切换 */
function FrpPage({ defaultService }: { defaultService: Service }) {
  const [initialService] = useState(defaultService)
  // 形如 frpc/proxies
  const [view, setView] = usePageTab(`${initialService}/status`)
  const [service, currentTab] = view.split('/') as [Service, string]
  const { data: serverRunning } = useServiceRunning('frps')
  const { data: clientRunning } = useServiceRunning('frpc')
  const { isMobile } = useResponsive()
  const isClient = service === 'frpc'
  const tabs = [
    { key: 'status', label: $gettext('Running Status') },
    isClient && { key: 'proxies', label: $gettext('Proxy Management') },
    isClient && { key: 'visitors', label: $gettext('Visitor Management') },
    { key: 'config', label: $gettext('Main Configuration') },
    { key: 'config-tune', label: $gettext('Parameter Tuning') },
    { key: 'logs', label: $gettext('Logs') },
  ]

  const handleService = (next: Service) => {
    const shared = !['proxies', 'visitors'].includes(currentTab)
    setView(`${next}/${shared ? currentTab : 'status'}`)
  }

  // 手机标签栏放不下，移到内容上方
  const serviceSwitch = (
    <Segmented<Service>
      block={isMobile}
      value={service}
      onChange={handleService}
      options={[
        {
          value: 'frps',
          label: <Badge status={serverRunning ? 'success' : 'default'} text="Frps" />,
        },
        {
          value: 'frpc',
          label: <Badge status={clientRunning ? 'success' : 'default'} text="Frpc" />,
        },
      ]}
    />
  )

  return (
    <PageContainer
      showFooter
      tabs={tabs}
      activeTab={currentTab}
      onTabChange={(key) => setView(`${service}/${key}`)}
      tabExtra={!isMobile && serviceSwitch}
    >
      {isMobile && <div className="mb-4">{serviceSwitch}</div>}
      {currentTab === 'status' && (
        <Flex key={service} vertical gap="medium">
          <ServiceStatus service={service} />
          <RunUserCard service={service} />
          <ServiceUsage service={service} />
        </Flex>
      )}
      {currentTab === 'proxies' && <FrpProxyView />}
      {currentTab === 'visitors' && <FrpVisitorView />}
      {currentTab === 'config-tune' && (isClient ? <FrpcConfigTuneView /> : <FrpsConfigTuneView />)}
      {currentTab === 'config' && (
        <ConfigEditorPane
          key={service}
          queryKey={['frp', 'config', service]}
          fetch={() => frp.config(service)}
          save={(content) => frp.saveConfig(service, content)}
          tip={
            isClient
              ? $gettext(
                  'This modifies the Frpc main configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
                )
              : $gettext(
                  'This modifies the Frps main configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
                )
          }
          height={isMobile ? 'max(20rem, calc(100dvh - 24.5rem))' : undefined}
          restart
        />
      )}
      {currentTab === 'logs' && (
        <div className="flex h-[calc(100dvh-15.5rem)] min-h-75 flex-col max-md:h-[calc(100dvh-16rem)]">
          <ClearableLog key={service} fill service={service} />
        </div>
      )}
    </PageContainer>
  )
}

interface RunUser {
  user: string
  group: string
}

function RunUserCard({ service }: { service: Service }) {
  const { data, error, refetch } = useQuery<RunUser>({
    queryKey: ['frp', 'user', service],
    queryFn: () => muteAlert(() => frp.user(service)),
  })

  if (!data) return <LoadState error={error} onRetry={refetch} />
  return <RunUserForm service={service} initial={data} />
}

function RunUserForm({ service, initial }: { service: Service; initial: RunUser }) {
  const queryKey = ['frp', 'user', service]
  const { formProps, changed, getValues, sync } = useDraftForm({ queryKey, saved: initial })

  const handleSave = async () => {
    const values = getValues()
    await frp.saveUser(service, values.user, values.group)
    queryClient.setQueryData(queryKey, values)
    sync(values)
    void queryClient.invalidateQueries({ queryKey: ['systemctl', 'status', service] })
    message.success($gettext('Saved successfully'))
  }

  return (
    <Form {...formProps}>
      <FormSection
        title={$gettext('Run User')}
        actions={
          <SubmitButton disabled={changed.length === 0} onSubmit={handleSave}>
            {$gettext('Save and Restart')}
          </SubmitButton>
        }
      >
        <Form.Item name="user" label={$gettext('User')} rules={[{ required: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name="group" label={$gettext('Group')} rules={[{ required: true }]}>
          <Input />
        </Form.Item>
      </FormSection>
    </Form>
  )
}
