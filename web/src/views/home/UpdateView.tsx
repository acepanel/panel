import {
  ArrowRightOutlined,
  CheckCircleFilled,
  CloseCircleFilled,
  DownloadOutlined,
  ExclamationCircleFilled,
  ReloadOutlined,
  RocketOutlined,
} from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Button, Card, Collapse, Empty, Flex, Spin, Tag, Timeline, Typography } from 'antd'
import { useState, type ReactNode } from 'react'

import home from '@/api/panel/home'
import ws from '@/api/ws'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import PageContainer from '@/components/system/PageContainer'
import { useTabStore } from '@/stores'
import { formatDateTime } from '@/utils/common'
import { $gettext } from '@/utils/gettext'
import { http } from '@/utils/http'

import ChangelogContent from './ChangelogContent'

type Phase = 'idle' | 'updating' | 'failed' | 'timeout'

interface Step {
  text: string
  at: number
}

interface Release {
  version: string
  type: string
  description: string
  updated_at: string
}

interface Status {
  icon: ReactNode
  title: string
  description?: ReactNode
  action?: ReactNode
}

const spin = <Spin size="large" />
const warning = <ExclamationCircleFilled className="text-warning" />

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// 关闭更新页再整页跳转，避免刷新后仍停留在此页
const finish = () => {
  useTabStore.getState().removeTab('/update')
  window.location.href = '/'
}

export default function UpdateView() {
  const [phase, setPhase] = useState<Phase>('idle')
  const [steps, setSteps] = useState<Step[]>([])
  const [errorMsg, setErrorMsg] = useState('')

  // 检查失败时在本页展示错误，不弹窗
  const {
    data: info,
    error: checkError,
    refetch: check,
  } = useQuery({ queryKey: ['home', 'updateInfo'], queryFn: () => home.updateInfo() })

  const addStep = (text: string) => setSteps((prev) => [...prev, { text, at: Date.now() }])

  // 重启期间请求会失败，静默轮询至新版本就绪
  const waitForRestart = async (targetVersion: string) => {
    addStep($gettext('Panel is restarting, please wait...'))
    const deadline = Date.now() + 120000
    while (Date.now() < deadline) {
      await sleep(3000)
      const data = await http.get('/home/system_info', { noAlert: true }).catch(() => null)
      if (data && (!targetVersion || data.panel_version === targetVersion)) return finish()
    }
    setPhase('timeout')
  }

  // 更新在服务端进行，离开本页不断开，完成后照常跳转
  const startUpdate = async () => {
    setSteps([])
    setPhase('updating')

    let settled = false
    const settle = (error?: string) => {
      if (settled) return
      settled = true
      if (error === undefined) return void waitForRestart(info.latest)
      setErrorMsg(error)
      setPhase('failed')
    }

    try {
      const socket = await ws.panelUpdate()
      socket.onmessage = (event) => {
        const { status, msg } = JSON.parse(event.data)
        if (status === 'progress') addStep(msg)
        else if (status === 'error') settle(msg)
        else if (status === 'success') settle()
      }
      // 未报错时断开可能是面板已重启
      socket.onclose = () => settle()
      socket.onerror = () => settle($gettext('WebSocket connection failed'))
    } catch {
      settle($gettext('WebSocket connection failed'))
    }
  }

  const getStatus = (): Status => {
    switch (phase) {
      case 'updating':
        return {
          icon: spin,
          title: $gettext('Updating to v%{ v }...', { v: info.latest }),
          description: $gettext('Please do not close or refresh this page during the update'),
        }
      case 'failed':
        return {
          icon: <CloseCircleFilled className="text-error" />,
          title: $gettext('Update failed'),
          description: errorMsg,
          action: <Button onClick={() => setPhase('idle')}>{$gettext('Back')}</Button>,
        }
      case 'timeout':
        return {
          icon: warning,
          title: $gettext('Update timed out'),
          description: $gettext(
            'Update may have failed, please check the panel logs and refresh manually.',
          ),
          action: (
            <Button type="primary" onClick={finish}>
              {$gettext('Refresh')}
            </Button>
          ),
        }
    }
    if (checkError) {
      return {
        icon: warning,
        title: $gettext('Failed to check for updates'),
        description: checkError.message,
        action: (
          <AppButton icon={<ReloadOutlined />} onClick={() => check()}>
            {$gettext('Retry')}
          </AppButton>
        ),
      }
    }
    if (!info) return { icon: spin, title: $gettext('Checking for updates...') }
    if (info.update) {
      return {
        icon: <RocketOutlined className="text-brand" />,
        title: $gettext('A new version is available'),
        description: (
          <Flex gap="small">
            v{info.current}
            <ArrowRightOutlined />
            <Typography.Text type="success">v{info.latest}</Typography.Text>
          </Flex>
        ),
        action: (
          <ConfirmDialog
            title={$gettext('Update Panel')}
            content={$gettext('Are you sure you want to update the panel?')}
            okText={$gettext('Update')}
            onConfirm={startUpdate}
          >
            <AppButton type="primary" icon={<DownloadOutlined />}>
              {$gettext('Update Now')}
            </AppButton>
          </ConfirmDialog>
        ),
      }
    }
    return {
      icon: <CheckCircleFilled className="text-success" />,
      title: $gettext('Current version is the latest'),
      description: $gettext('Current version: v%{ v }', { v: info.current }),
      action: (
        <AppButton icon={<ReloadOutlined />} onClick={() => check()}>
          {$gettext('Check Again')}
        </AppButton>
      ),
    }
  }

  return (
    <PageContainer showFooter bare>
      <StatusCard {...getStatus()} />
      {phase === 'idle'
        ? info && !checkError && <Changelog info={info} />
        : steps.length > 0 && <ProgressCard steps={steps} phase={phase} />}
    </PageContainer>
  )
}

function StatusCard({ icon, title, description, action }: Status) {
  return (
    <Card variant="borderless">
      <Flex wrap align="center" gap="medium">
        <span className="flex text-4xl">{icon}</span>
        <div className="min-w-48 flex-1">
          <Typography.Title level={4} className="m-0">
            {title}
          </Typography.Title>
          <div className="wrap-anywhere text-text-secondary">{description}</div>
        </div>
        {action}
      </Flex>
    </Card>
  )
}

/** 最后一步为当前步骤，耗时计至下一步开始 */
function ProgressCard({ steps, phase }: { steps: Step[]; phase: Phase }) {
  const current = {
    idle: {},
    updating: { loading: true },
    failed: { color: 'red', icon: <CloseCircleFilled /> },
    timeout: { color: 'orange', icon: <ExclamationCircleFilled /> },
  }[phase]

  return (
    <Card variant="borderless">
      <Timeline
        className="*:last:min-h-0"
        items={steps.map(({ text, at }, index) => {
          const next = steps[index + 1]
          if (!next) return { ...current, content: <strong>{text}</strong> }
          return {
            color: 'green',
            icon: <CheckCircleFilled />,
            content: (
              <Flex gap="small">
                {text}
                <Typography.Text type="secondary">
                  {((next.at - at) / 1000).toFixed(1)}s
                </Typography.Text>
              </Flex>
            ),
          }
        })}
      />
    </Card>
  )
}

/** 有更新时为待更新的各版本，已是最新时为当前版本 */
function Changelog({ info }: { info: any }) {
  const releases: Release[] = info.versions ?? []

  const renderHeader = ({ version, type, updated_at }: Release) => (
    <Flex wrap align="center" gap="small">
      <Typography.Text strong>v{version}</Typography.Text>
      {info.update && version === info.latest && <Tag color="green">{$gettext('Latest')}</Tag>}
      <Tag color={type === 'beta' ? 'orange' : undefined}>
        {type === 'beta' ? $gettext('Beta') : $gettext('Stable')}
      </Tag>
      <Typography.Text type="secondary" className="ml-auto">
        {formatDateTime(updated_at, 'YYYY-MM-DD')}
      </Typography.Text>
    </Flex>
  )

  const renderReleases = () => {
    const [first] = releases
    if (!first) {
      return <Empty description={$gettext('No changelog available')} />
    }
    if (releases.length === 1) {
      return (
        <Flex vertical gap="medium">
          {renderHeader(first)}
          <ChangelogContent content={first.description} />
        </Flex>
      )
    }
    return (
      <Collapse
        defaultActiveKey={first.version}
        items={releases.map((release) => ({
          key: release.version,
          label: renderHeader(release),
          children: <ChangelogContent content={release.description} />,
        }))}
      />
    )
  }

  return (
    <Card variant="borderless" title={$gettext('Changelog')}>
      {renderReleases()}
    </Card>
  )
}
