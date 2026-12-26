import { useQuery } from '@tanstack/react-query'
import { Badge, Button, Result } from 'antd'
import type { ComponentType } from 'react'

import firewall from '@/api/panel/firewall'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import LoadState from '@/components/system/LoadState'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import TamperView from '@/views/tamper/TamperView'

import ForwardView from './ForwardView'
import IpRuleView from './IpRuleView'
import RuleView from './RuleView'
import ScanView from './ScanView'
import SettingView from './SettingView'
import { statusKey, useEnableWarning } from './shared'
import SubscriptionView from './SubscriptionView'

// 防火墙未运行时不可用
const ruleViews: Record<string, ComponentType> = {
  rule: RuleView,
  'ip-rule': IpRuleView,
  subscription: SubscriptionView,
  forward: ForwardView,
}

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('rule')
  const { data, error, refetch } = useQuery({
    queryKey: statusKey,
    queryFn: () => muteAlert(() => firewall.status()),
  })

  const CurrentRules = ruleViews[currentTab]

  const renderUnavailable = () => {
    if (!data) return <LoadState error={error} onRetry={refetch} />
    return data.name ? <Stopped name={data.name} /> : <NotInstalled onRetry={refetch} />
  }

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'rule', label: $gettext('Port Rules') },
        { key: 'ip-rule', label: $gettext('IP Rules') },
        { key: 'subscription', label: $gettext('IP Subscriptions') },
        { key: 'forward', label: $gettext('Port Forwarding') },
        { key: 'scan', label: $gettext('Scan Awareness') },
        { key: 'tamper', label: $gettext('Tamper Protection') },
        { key: 'setting', label: $gettext('Settings') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
      tabExtra={data && <StatusButton status={data} onClick={() => setCurrentTab('setting')} />}
    >
      {CurrentRules && (data?.running ? <CurrentRules /> : renderUnavailable())}
      {currentTab === 'scan' && <ScanView />}
      {currentTab === 'tamper' && <TamperView />}
      {currentTab === 'setting' && <SettingView />}
    </PageContainer>
  )
}

/** 防火墙名称和运行状态，点击打开设置 */
function StatusButton({ status, onClick }: { status: any; onClick: () => void }) {
  const { name, running } = status
  const stateText = () => {
    if (!name) return $gettext('Not Installed')
    return running ? $gettext('Running') : $gettext('Stopped')
  }

  return (
    <Button type="text" onClick={onClick}>
      <Badge
        status={running ? 'success' : 'default'}
        text={
          <>
            <span className="max-md:hidden">{name || $gettext('Firewall')} </span>
            {stateText()}
          </>
        }
      />
    </Button>
  )
}

function Stopped({ name }: { name: string }) {
  const enableWarning = useEnableWarning()

  const handleEnable = async () => {
    await firewall.updateStatus(true)
    await queryClient.invalidateQueries({ queryKey: statusKey })
    message.success($gettext('Enabled successfully'))
  }

  return (
    <Result
      status="warning"
      title={$gettext('The firewall is not enabled')}
      subTitle={$gettext('Current firewall: %{ name }', { name })}
      extra={
        <ConfirmDialog okText={$gettext('Enable')} content={enableWarning} onConfirm={handleEnable}>
          <AppButton type="primary">{$gettext('Enable')}</AppButton>
        </ConfirmDialog>
      }
    />
  )
}

function NotInstalled({ onRetry }: { onRetry: () => unknown }) {
  return (
    <Result
      status="warning"
      title={$gettext('No supported firewall detected, please install firewalld or ufw')}
      extra={<AppButton onClick={onRetry}>{$gettext('Refresh')}</AppButton>}
    />
  )
}
