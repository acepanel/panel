import {
  DatabaseOutlined,
  DockerOutlined,
  DownOutlined,
  GlobalOutlined,
  HeartOutlined,
  ProjectOutlined,
  ScheduleOutlined,
} from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Dropdown, Flex, Skeleton, Tooltip, Typography } from 'antd'
import { Fragment, useEffect, useState } from 'react'
import { Link } from 'react-router'

import home from '@/api/panel/home'
import LoadError from '@/components/system/LoadError'
import PageContainer from '@/components/system/PageContainer'
import { useTabStore, useVisibleMenus } from '@/stores'
import { formatDuration } from '@/utils/common'
import { confirmAction } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { openPage } from '@/utils/navigation'

import QuickApps from './QuickApps'
import RealtimeMonitor from './RealtimeMonitor'
import ResourceOverview from './ResourceOverview'

const updateTTL = 6 * 3600 * 1000

export default function IndexView() {
  const [nets, setNets] = useState<string[]>([])
  const [disks, setDisks] = useState<string[]>([])
  // 面板或服务器重启后停止采样
  const [paused, setPaused] = useState(false)
  const {
    data: systemInfo,
    error,
    refetch,
  } = useQuery({
    queryKey: ['home', 'systemInfo'],
    queryFn: () => muteAlert(() => home.systemInfo()),
  })
  const source = { nets, disks, paused }

  // 固定的标签页切走再回来时恢复采样
  useEffect(() => () => setPaused(false), [])

  return (
    <PageContainer showFooter bare>
      {window.location.protocol === 'http:' && (
        <Alert
          showIcon
          type="error"
          // 手机上按钮另起一行，与文字左对齐
          className="max-md:flex-wrap"
          classNames={{ actions: 'max-md:mt-2 max-md:basis-full max-md:ps-3.5' }}
          title={$gettext(
            'You are accessing the panel over unencrypted HTTP. Passwords, sessions and everything you do here can be intercepted or tampered with on the network. HTTP access will be removed in an upcoming release, please enable HTTPS in the panel settings as soon as possible.',
          )}
          action={
            <Button size="small" onClick={() => openPage('/setting', 'safe')}>
              {$gettext('Enable HTTPS')}
            </Button>
          }
        />
      )}
      {systemInfo?.os_eol && (
        <Alert
          showIcon
          type="info"
          title={$gettext(
            'Your operating system %{ os_name } has reached its end-of-life. Please consider upgrading to a supported version to ensure optimal performance and security.',
            { os_name: systemInfo.os_name },
          )}
        />
      )}
      {systemInfo && !systemInfo.os_supported && (
        <Alert
          showIcon
          type="warning"
          title={$gettext(
            'Your operating system %{ os_name } is not officially supported. Some features may not work as expected. Please consider using a supported operating system for the best experience.',
            { os_name: systemInfo.os_name },
          )}
        />
      )}
      <Card variant="borderless">
        <Flex vertical gap="medium">
          <Flex wrap align="center" justify="space-between" gap="small">
            <Identity info={systemInfo} failed={!!error} />
            <Actions onRestarted={() => setPaused(true)} />
          </Flex>
          <Counts />
        </Flex>
      </Card>
      <ResourceOverview {...source} />
      {/* 右侧图表随左侧两块的总高度伸缩，窄屏排成一列 */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
          <QuickApps />
          <Card
            variant="borderless"
            title={$gettext('Environment Information')}
            className="max-lg:order-last lg:flex-1"
          >
            <EnvironmentInfo info={systemInfo} error={error} onRetry={refetch} />
          </Card>
        </div>
        <RealtimeMonitor
          source={source}
          netOptions={systemInfo?.nets}
          diskOptions={systemInfo?.disks}
          onNetsChange={setNets}
          onDisksChange={setDisks}
        />
      </div>
    </PageContainer>
  )
}

function Identity({ info, failed }: { info: any; failed: boolean }) {
  if (!info) return failed ? '-' : <Skeleton.Input active size="small" />

  return (
    <Flex wrap align="baseline" className="min-w-0 gap-x-3">
      <Typography.Title level={4} className="m-0 break-all">
        {info.hostname}
      </Typography.Title>
      <Typography.Text type="secondary">
        {$gettext('AcePanel')} {info.panel_version}
      </Typography.Text>
    </Flex>
  )
}

function Actions({ onRestarted }: { onRestarted: () => void }) {
  const [restarting, setRestarting] = useState(false)
  // 离线模式下后端直接拒绝，失败后不再重试
  const { data: hasUpdate } = useQuery({
    queryKey: ['home', 'checkUpdate'],
    queryFn: () => home.checkUpdate(),
    select: ({ update }) => update,
    staleTime: updateTTL,
    gcTime: updateTTL,
    retryOnMount: false,
  })

  const restartPanel = async () => {
    setRestarting(true)
    const close = message.loading($gettext('Panel restarting...'), 0)
    try {
      await home.restart()
    } finally {
      close()
      setRestarting(false)
    }
    onRestarted()
    message.success($gettext('Panel restarted successfully'))
    // 期间切到别的标签页则不重载，以免打断操作
    setTimeout(() => {
      if (window.location.pathname === '/') useTabStore.getState().reloadTab()
    }, 3000)
  }

  const restartServer = () =>
    confirmAction({
      title: $gettext('Restart Server'),
      content: $gettext(
        'Are you sure you want to restart the server? This will disconnect all connections.',
      ),
      okText: $gettext('Restart'),
      onConfirm: async () => {
        await home.restartServer()
        onRestarted()
        message.loading($gettext('Server restarting...'))
      },
    })

  return (
    <Flex wrap gap="small">
      <Tooltip title={hasUpdate && $gettext('A new version is available')}>
        <Button type={hasUpdate ? 'primary' : 'default'} onClick={() => openPage('/update')}>
          {$gettext('Update')}
        </Button>
      </Tooltip>
      <Dropdown
        trigger={['click']}
        disabled={restarting}
        menu={{
          items: [
            { key: 'panel', label: $gettext('Restart Panel'), onClick: restartPanel },
            {
              key: 'server',
              label: $gettext('Restart Server'),
              danger: true,
              onClick: restartServer,
            },
          ],
        }}
      >
        <Button loading={restarting} icon={<DownOutlined />} iconPlacement="end">
          {$gettext('Restart')}
        </Button>
      </Dropdown>
      <Button icon={<HeartOutlined />} onClick={() => window.open('https://afdian.com/a/tnborg')}>
        {$gettext('Sponsor Support')}
      </Button>
    </Flex>
  )
}

function Counts() {
  const menus = useVisibleMenus()
  const { data } = useQuery({
    queryKey: ['home', 'countInfo'],
    queryFn: () => muteAlert(() => home.countInfo()),
  })

  const items = [
    { label: $gettext('Website'), value: data?.website, to: '/website', icon: <GlobalOutlined /> },
    {
      label: $gettext('Database'),
      value: data?.database,
      to: '/database',
      icon: <DatabaseOutlined />,
    },
    { label: $gettext('Project'), value: data?.project, to: '/project', icon: <ProjectOutlined /> },
    {
      label: $gettext('Container'),
      value: data?.container,
      to: '/container',
      icon: <DockerOutlined />,
    },
    {
      label: $gettext('Scheduled Tasks'),
      value: data?.cron,
      to: '/task',
      tab: 'cron',
      icon: <ScheduleOutlined />,
    },
    // 容器引擎未安装时后端返回 -1
  ].filter(({ to, value }) => menus.some(({ path }) => path === to) && (!data || value >= 0))

  return (
    <div className="grid auto-cols-fr grid-flow-col gap-3 empty:hidden max-md:gap-1.5">
      {items.map(({ label, value, to, tab, icon }) => (
        <Link
          key={to}
          to={to}
          onClick={() => tab && useTabStore.getState().setView(to, tab)}
          className="group flex items-center justify-between rounded-md bg-bg-subtle px-4 py-3 transition-colors hover:bg-brand-subtle max-md:px-1 max-md:py-2 max-md:text-center"
        >
          <div className="min-w-0 max-md:w-full">
            <div className="text-text-secondary max-md:text-xs">{label}</div>
            <div className="text-2xl text-text-primary tabular-nums max-md:text-xl">
              {value ?? '-'}
            </div>
          </div>
          <span className="text-2xl text-text-disabled transition-colors group-hover:text-brand max-md:hidden">
            {icon}
          </span>
        </Link>
      ))}
    </div>
  )
}

interface EnvironmentInfoProps {
  info: any
  error: Error | null
  onRetry: () => unknown
}

function EnvironmentInfo({ info, error, onRetry }: EnvironmentInfoProps) {
  if (!info) {
    if (error) return <LoadError error={error} onRetry={onRetry} />
    return <Skeleton active title={false} paragraph={{ rows: 5 }} />
  }

  const items = [
    [$gettext('System Version'), `${info.os_name} ${info.kernel_arch}`],
    [$gettext('System Kernel Version'), info.kernel_version],
    [$gettext('System Uptime'), formatDuration(info.uptime)],
    [
      $gettext('Panel Internal Version'),
      `${info.commit_hash} ${info.go_version} ${info.build_time}`,
    ],
    [
      $gettext('Panel Compile Information'),
      `${info.build_id} ${info.build_user}/${info.build_host}`,
    ],
  ]

  return (
    <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3">
      {items.map(([label, value]) => (
        <Fragment key={label}>
          <dt className="text-text-secondary">{label}</dt>
          <dd className="m-0 wrap-anywhere">{value}</dd>
        </Fragment>
      ))}
    </dl>
  )
}
