import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Flex, Typography } from 'antd'
import { useState } from 'react'

import tamper from '@/api/panel/tamper'
import AppButton from '@/components/system/AppButton'
import LoadState from '@/components/system/LoadState'
import SubTabs from '@/components/system/SubTabs'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import LogPane from './LogPane'
import RuleModal, { type Rule } from './RuleModal'
import RulePane from './RulePane'
import SettingPane from './SettingPane'

export default function TamperView() {
  const [currentTab, setCurrentTab] = useState('rule')
  const [modalOpen, setModalOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<Rule>()
  const {
    data: status,
    error,
    refetch,
  } = useQuery({
    queryKey: ['tamper', 'status'],
    queryFn: () => muteAlert(() => tamper.status()),
  })

  if (!status) return <LoadState error={error} onRetry={refetch} />

  const running = status.supported && status.stats.running

  const openModal = (rule?: Rule) => {
    setEditingRule(rule)
    setModalOpen(true)
  }

  const inactiveAlert = !running && (
    <InactiveAlert
      status={status}
      currentTab={currentTab}
      onTabChange={setCurrentTab}
      onAddRule={() => openModal()}
    />
  )

  return (
    <>
      <SubTabs
        activeKey={currentTab}
        onChange={setCurrentTab}
        extra={running && <StatusLine status={status} />}
        items={[
          {
            key: 'rule',
            label: $gettext('Protection Rules'),
            children: (
              <>
                {inactiveAlert}
                <RulePane onEdit={openModal} />
              </>
            ),
          },
          {
            key: 'log',
            label: $gettext('Interception Logs'),
            children: (
              <>
                {inactiveAlert}
                <LogPane />
              </>
            ),
          },
          {
            key: 'setting',
            label: $gettext('Settings'),
            children: (
              <>
                {inactiveAlert}
                <SettingPane setting={status.setting} ebpf={status.ebpf} />
              </>
            ),
          },
        ]}
      />
      <RuleModal open={modalOpen} onOpenChange={setModalOpen} rule={editingRule} />
    </>
  )
}

/** 保护状态、模式与数量，手机上状态独占一行 */
function StatusLine({ status: { stats, setting } }: { status: any }) {
  const text = [
    stats.running ? $gettext('Protecting') : $gettext('Stopped'),
    setting.mode === 'ebpf' ? 'eBPF-LSM' : $gettext('File Lock (chattr)'),
  ].join(' · ')
  const counts = [
    { label: $gettext('Protected Directories'), value: stats.protected_dirs },
    { label: $gettext('Protected Files'), value: stats.protected_files },
  ]

  return (
    <Flex wrap className="gap-x-6 gap-y-1">
      <span className="max-md:w-full">
        {stats.running ? <Badge status="success" text={text} /> : text}
      </span>
      {counts.map(({ label, value }) => (
        <span key={label}>
          <Typography.Text type="secondary">{label}</Typography.Text> {value.toLocaleString()}
        </span>
      ))}
    </Flex>
  )
}

interface InactiveAlertProps {
  status: any
  currentTab: string
  onTabChange: (key: string) => void
  onAddRule: () => void
}

/** 没有在保护时说明原因并给出操作 */
function InactiveAlert({ status, currentTab, onTabChange, onAddRule }: InactiveAlertProps) {
  const { supported, setting, ebpf } = status
  // 启用后没有生效的规则时后端不运行保护
  const { data: rules } = useQuery({
    queryKey: ['tamper', 'rules', 1, 10000],
    queryFn: () => muteAlert(() => tamper.rules(1, 10000)),
    enabled: supported && setting.enabled,
  })
  const noRule = setting.enabled && rules && !rules.items?.some(({ enabled }: Rule) => enabled)

  const handleEnable = async () => {
    // 设置页里有原因和激活按钮
    if (setting.mode === 'ebpf' && !ebpf.available) {
      message.error($gettext('eBPF mode is not available, please activate it first'))
      onTabChange('setting')
      return
    }
    await tamper.saveSetting({ ...setting, enabled: true })
    await queryClient.invalidateQueries({ queryKey: ['tamper'] })
    message.success($gettext('Saved successfully'))
  }

  if (!supported) {
    return (
      <Alert
        showIcon
        type="error"
        className="mb-4"
        title={$gettext('Tamper protection is only supported on Linux.')}
      />
    )
  }

  if (noRule) {
    return (
      <Alert
        showIcon
        type="warning"
        className="mb-4"
        title={$gettext(
          'Protection is enabled but no rule is active, add or enable a rule to start protecting.',
        )}
        // 规则页自带添加按钮
        action={
          currentTab !== 'rule' && (
            <Button size="small" onClick={onAddRule}>
              {$gettext('Add Rule')}
            </Button>
          )
        }
      />
    )
  }

  return (
    <Alert
      showIcon
      type="warning"
      className="mb-4"
      title={<StatusLine status={status} />}
      // 设置页自带开关
      action={
        currentTab !== 'setting' && (
          <AppButton size="small" onClick={handleEnable}>
            {$gettext('Enable Protection')}
          </AppButton>
        )
      }
    />
  )
}
