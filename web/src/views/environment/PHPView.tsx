import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Flex } from 'antd'
import { useState } from 'react'
import { useParams } from 'react-router'

import openlitespeed from '@/api/apps/openlitespeed'
import php from '@/api/panel/environment/php'
import home from '@/api/panel/home'
import systemctl from '@/api/panel/systemctl'
import LoadStatusTable from '@/components/common/LoadStatusTable'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import AppButton from '@/components/system/AppButton'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { useResponsive } from '@/hooks/useResponsive'
import { message, notification } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { openPage } from '@/utils/navigation'

import CliButton from './CliButton'
import { useEnvTitle } from './hooks/useEnvTitle'
import ComposerTab from './php/ComposerTab'
import ConfigTab from './php/ConfigTab'
import LogTab from './php/LogTab'
import ModulesTab from './php/ModulesTab'
import OpcacheTab from './php/OpcacheTab'
import PhpInfoButton from './php/PhpInfoButton'
import ProcessCard from './php/ProcessCard'
import TuneTab from './php/TuneTab'

/** 配置保存后需重载服务才生效 */
function notifyReload(service: string) {
  const key = `reload-${service}`
  const handleReload = async () => {
    await systemctl.reload(service)
    notification.destroy(key)
    message.success($gettext('Reloaded successfully'))
  }

  notification.success({
    key,
    duration: 10,
    title: $gettext('Saved successfully'),
    description: $gettext('Reload the service to apply the changes'),
    actions: (
      <AppButton type="primary" size="small" onClick={handleReload}>
        {$gettext('Reload')}
      </AppButton>
    ),
  })
}

export default function PHPView() {
  const slug = Number(useParams().slug)
  const service = `php-fpm-${slug}`
  const title = useEnvTitle('php')
  const { isMobile } = useResponsive()
  const [currentTab, setCurrentTab] = usePageTab('status')
  const [configTarget, setConfigTarget] = useState('main')
  const [logSource, setLogSource] = useState('service')

  const { data: env } = useQuery({
    queryKey: ['home', 'installedEnvironment'],
    queryFn: () => home.installedEnvironment(),
  })
  const { data: protocols } = useQuery({
    queryKey: ['openlitespeed', 'php'],
    queryFn: () => openlitespeed.php(),
    enabled: env?.webserver === 'openlitespeed',
  })
  // LSAPI 下 PHP 由 OpenLiteSpeed 拉起
  const takeover = !!protocols?.some((item: any) => item.version === slug && item.lsapi)

  const handleSaved = () => {
    // LSAPI 保存时已自动重载
    if (takeover) return false
    notifyReload(service)
    return true
  }

  // 手机标签栏放不下，移到内容上方
  const actions = (
    <Flex gap="small">
      <PhpInfoButton slug={slug} title={title} />
      <CliButton setCli={() => php.setCli(slug)} />
    </Flex>
  )

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'status', label: $gettext('Running Status') },
        { key: 'modules', label: $gettext('Module Management') },
        { key: 'config-tune', label: $gettext('Parameter Tuning') },
        { key: 'config', label: $gettext('Configuration') },
        { key: 'opcache', label: 'OPcache' },
        { key: 'composer', label: 'Composer' },
        { key: 'log', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
      tabExtra={!isMobile && actions}
    >
      {currentTab === 'status' && (
        <Flex vertical gap="medium">
          {isMobile && actions}
          {takeover && (
            <Alert
              showIcon
              type="info"
              title={$gettext(
                'PHP requests are handled by OpenLiteSpeed over LSAPI and do not go through php-fpm, so its stopped state does not affect websites.',
              )}
              description={$gettext(
                'Processes are managed by OpenLiteSpeed under LSAPI, so php-fpm metrics do not apply here. Live status is on the OpenLiteSpeed app page.',
              )}
              action={
                <Button size="small" onClick={() => openPage('/apps/openlitespeed')}>
                  {$gettext('View')}
                </Button>
              }
            />
          )}
          <ServiceStatus title={title} service={service} showReload />
          <LoadStatusTable queryKey={['php', 'load', slug]} fetch={() => php.load(slug)} />
          <ServiceUsage service={service} hideProcesses />
          <ProcessCard slug={slug} />
        </Flex>
      )}
      {currentTab === 'modules' && <ModulesTab slug={slug} />}
      {currentTab === 'config-tune' && <TuneTab slug={slug} onSaved={handleSaved} />}
      {currentTab === 'config' && (
        <ConfigTab
          slug={slug}
          target={configTarget}
          onTargetChange={setConfigTarget}
          onSaved={handleSaved}
        />
      )}
      {currentTab === 'opcache' && (
        <OpcacheTab slug={slug} onOpenModules={() => setCurrentTab('modules')} />
      )}
      {currentTab === 'composer' && <ComposerTab slug={slug} />}
      {currentTab === 'log' && (
        <LogTab slug={slug} service={service} source={logSource} onSourceChange={setLogSource} />
      )}
    </PageContainer>
  )
}
