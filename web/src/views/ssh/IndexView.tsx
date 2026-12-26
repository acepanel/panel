import {
  FontSizeOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  PlusOutlined,
  SwapOutlined,
} from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { useEventListener, useLocalStorageState } from 'ahooks'
import { Badge, Button, ConfigProvider, Dropdown, Flex, InputNumber, Popover } from 'antd'
import clsx from 'clsx'
import { useEffect, useRef, useState, type MouseEvent } from 'react'

import ssh from '@/api/panel/ssh'
import LoadError from '@/components/system/LoadError'
import PageContainer from '@/components/system/PageContainer'
import SessionTabs from '@/components/system/SessionTabs'
import { useAntdTheme } from '@/design'
import { usePx } from '@/design/scale'
import { generateRandomString } from '@/utils/common'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import HostDrawer from './HostDrawer'
import HostList, { LOCAL_HOST_ID, type Host } from './HostList'
import SftpPanel from './SftpPanel'
import TerminalPane, { type TerminalHandle } from './TerminalPane'
import type { TerminalState } from './terminalSession'

interface Session {
  id: string
  /** 空为文件互传 */
  hostId?: number
  name: string
  state: TerminalState
}

const badges = { connecting: 'processing', connected: 'success', closed: 'error' } as const

/** 同名会话从 2 开始编号 */
const createSession = (sessions: Session[], name: string, hostId?: number): Session => {
  const used = new Set(sessions.map((session) => session.name))
  let unique = name
  for (let n = 2; used.has(unique); n++) unique = `${name} (${n})`
  return {
    id: generateRandomString(8),
    hostId,
    name: unique,
    state: { status: 'connecting' },
  }
}

export default function IndexView() {
  const [sessions, setSessions] = useState(() => [
    createSession([], $gettext('Local'), LOCAL_HOST_ID),
  ])
  const [activeId, setActiveId] = useState(() => sessions[0]!.id)
  const px = usePx()
  const darkTheme = useAntdTheme(true)
  const [fontSize = px(14), setFontSize] = useLocalStorageState<number>('terminal-font-size')
  const [hostsOpen, setHostsOpen] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  // 当前会话的终端，文件互传时为空
  const terminal = useRef<TerminalHandle>(null)
  const focusTerminal = () => terminal.current?.focus()

  const { data, error, refetch } = useQuery({
    queryKey: ['ssh', 'list', 1, 10000],
    queryFn: () => muteAlert(() => ssh.list(1, 10000)),
  })
  // 列表后的读取失败提示，本机始终可用
  const loadError = error && <LoadError error={error} onRetry={refetch} />
  const hosts: Host[] = [
    { id: LOCAL_HOST_ID, name: $gettext('Local') },
    ...(data?.items ?? []).map(({ id, name, host, port, config, remark }: any) => ({
      id,
      name: name || host,
      address: `${config.user}@${host}:${port}`,
      remark,
    })),
  ]

  useEffect(focusTerminal, [activeId])

  // 按 Esc 等方式退出全屏时同步
  useEventListener(
    'fullscreenchange',
    () => {
      if (!document.fullscreenElement) setFullscreen(false)
    },
    { target: () => document },
  )

  const openSession = (name: string, hostId?: number) => {
    const session = createSession(sessions, name, hostId)
    setSessions([...sessions, session])
    setActiveId(session.id)
  }

  const openHost = (id: number) => {
    openSession(hosts.find((host) => host.id === id)!.name, id)
    setHostsOpen(false)
  }

  const openTransfer = () => openSession($gettext('File Transfer'))

  const closeSession = (id: string) => {
    const index = sessions.findIndex((session) => session.id === id)
    const rest = sessions.filter((session) => session.id !== id)
    setSessions(rest)
    if (id === activeId) setActiveId(rest[Math.min(index, rest.length - 1)]?.id ?? '')
  }

  const updateState = (id: string, patch: Partial<TerminalState>) =>
    setSessions((prev) =>
      prev.map((session) =>
        session.id === id ? { ...session, state: { ...session.state, ...patch } } : session,
      ),
    )

  // 整个页面全屏，抽屉、弹窗等浮层才可见
  const toggleFullscreen = () => {
    setFullscreen(!fullscreen)
    const request = fullscreen
      ? document.exitFullscreen?.()
      : document.documentElement.requestFullscreen?.()
    // 浏览器不支持时仍铺满页面
    request?.catch(() => {})
    focusTerminal()
  }

  return (
    <PageContainer bare flex>
      {/* 终端固定暗色，不随面板主题切换 */}
      <ConfigProvider theme={darkTheme}>
        <div
          className={clsx(
            'dark flex min-h-0 flex-1 flex-col overflow-hidden bg-bg-terminal text-text-primary',
            fullscreen ? 'fixed inset-0 z-[900]' : 'rounded-lg border border-border-default',
          )}
        >
          <SessionTabs
            className="shrink-0 p-2"
            locale={{
              addAriaLabel: $gettext('New Session'),
              removeAriaLabel: $gettext('Close'),
            }}
            activeKey={activeId}
            items={sessions.map(({ id, hostId, name, state: { status, latency } }) => ({
              key: id,
              icon: hostId === undefined ? <SwapOutlined /> : undefined,
              label: (
                <Flex align="center" gap="small" className="inline-flex" title={name}>
                  {hostId !== undefined && <Badge status={badges[status]} />}
                  <span className="max-w-50 truncate">{name}</span>
                  {status === 'connected' && latency !== undefined && (
                    <span className="text-xs text-text-tertiary tabular-nums">{latency}ms</span>
                  )}
                </Flex>
              ),
            }))}
            onTabClick={(id) => {
              setActiveId(id)
              focusTerminal()
            }}
            onEdit={(target, action) => {
              if (action === 'remove') return closeSession(target as string)
              // 键盘触发的点击落在按钮上，转给里面的 Dropdown
              const event = target as MouseEvent<HTMLElement>
              const button = event.currentTarget
              if (event.target === button) (button.firstElementChild as HTMLElement).click()
            }}
            addIcon={
              <Dropdown
                trigger={['click']}
                menu={{
                  className: 'cus-scroll-y max-h-[60vh]',
                  items: [
                    ...hosts.map(({ id, name, address }) => ({
                      key: id,
                      label: name,
                      extra: address?.replace(/:\d+$/, ''),
                      onClick: () => openHost(id),
                    })),
                    error && {
                      key: 'retry',
                      danger: true,
                      label: error.message,
                      extra: $gettext('Retry'),
                      onClick: () => refetch(),
                    },
                    { type: 'divider' },
                    { key: 'sftp', label: $gettext('File Transfer'), onClick: openTransfer },
                    {
                      key: 'hosts',
                      label: $gettext('Manage Hosts'),
                      onClick: () => setHostsOpen(true),
                    },
                  ],
                }}
              >
                {/* 撑满按钮，点边缘也能打开 */}
                <span
                  className="-mx-2 flex h-8 items-center justify-center"
                  title={$gettext('New Session')}
                >
                  <PlusOutlined />
                </span>
              </Dropdown>
            }
            tabBarExtraContent={
              <Flex className="ps-2">
                <Popover
                  trigger="click"
                  placement="bottomRight"
                  title={$gettext('Font Size')}
                  content={
                    <InputNumber
                      className="w-full"
                      min={10}
                      max={32}
                      value={fontSize}
                      onChange={(size) => size && setFontSize(size)}
                    />
                  }
                >
                  <Button
                    type="text"
                    icon={<FontSizeOutlined />}
                    title={$gettext('Font Size')}
                    aria-label={$gettext('Font Size')}
                  />
                </Popover>
                <Button
                  type="text"
                  icon={fullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
                  title={fullscreen ? $gettext('Exit Fullscreen') : $gettext('Fullscreen')}
                  onClick={toggleFullscreen}
                />
              </Flex>
            }
          />
          <div className="relative min-h-0 flex-1">
            {sessions.map(({ id, hostId, state }) => (
              <div key={id} className={clsx('absolute inset-0', id !== activeId && 'hidden')}>
                {hostId === undefined ? (
                  <SftpPanel hosts={hosts.map((host) => ({ label: host.name, value: host.id }))} />
                ) : (
                  <TerminalPane
                    ref={id === activeId ? terminal : null}
                    hostId={hostId}
                    state={state}
                    onStateChange={(patch) => updateState(id, patch)}
                    fontSize={fontSize}
                    onFontSizeChange={setFontSize}
                  />
                )}
              </div>
            ))}
            {!sessions.length && (
              <Flex vertical gap="medium" className="cus-scroll-y h-full p-2">
                <div className="text-lg font-semibold">{$gettext('New Session')}</div>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-2">
                  <HostList tiles hosts={hosts} onSelect={openHost} />
                </div>
                {loadError}
                <Flex gap="small">
                  <Button onClick={openTransfer}>{$gettext('File Transfer')}</Button>
                  <Button onClick={() => setHostsOpen(true)}>{$gettext('Manage Hosts')}</Button>
                </Flex>
              </Flex>
            )}
          </div>
        </div>
      </ConfigProvider>
      <HostDrawer
        open={hostsOpen}
        onOpenChange={setHostsOpen}
        hosts={hosts}
        loadError={loadError}
        onSelect={openHost}
        afterClose={focusTerminal}
      />
    </PageContainer>
  )
}
