import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  FontSizeOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  SearchOutlined,
} from '@ant-design/icons'
import { useFullscreen, useLocalStorageState, useSize } from 'ahooks'
import {
  Badge,
  Button,
  ConfigProvider,
  Empty,
  Flex,
  InputNumber,
  Popover,
  Spin,
  Switch,
  Tag,
  type ButtonProps,
} from 'antd'
import clsx from 'clsx'
import { useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react'
import { useStore } from 'zustand'

import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import { useAntdTheme } from '@/design'
import { usePx } from '@/design/scale'
import { useResponsive } from '@/hooks/useResponsive'
import { useRetained } from '@/hooks/useRetained'
import { copyText } from '@/utils/clipboard'
import { $gettext, $ngettext } from '@/utils/gettext'

import { LogEngine, type LogSource } from './realtime-log/LogEngine'
import LogLines, { type LogLinesHandle } from './realtime-log/LogLines'
import LogSearch from './realtime-log/LogSearch'

export type { LogSource }

export interface LogHandle {
  /** 清空画面并重新加载 */
  clear: () => void
}

interface RealtimeLogProps extends LogSource {
  /** 须给高度，缺省撑到页面底部 */
  className?: string
  /** 传入时工具栏显示清空按钮，确认后执行 */
  onClear?: () => unknown
  /** 工具栏左侧的标题，缺省为日志来源 */
  title?: ReactNode
  /** 工具栏末尾的附加操作 */
  actions?: ReactNode
  ref?: Ref<LogHandle>
}

const shellClass =
  'dark relative flex flex-col overflow-hidden rounded-md border border-border-default bg-bg-terminal text-text-primary [&:fullscreen]:rounded-none [&:fullscreen]:border-none'
const barClass = 'min-h-12 shrink-0 gap-x-4 gap-y-1 border-b border-border-default px-3 py-1.5'

/** path、service、container 三选一，都没有时只显示标题 */
export default function RealtimeLog({
  path,
  service,
  container,
  className = 'h-[calc(100dvh-15.5rem)] min-h-75 max-md:h-[calc(100dvh-13rem)]',
  onClear,
  title,
  actions,
  ref,
}: RealtimeLogProps) {
  const [round, setRound] = useState(0)
  const darkTheme = useAntdTheme(true)
  const reload = () => setRound((value) => value + 1)
  useImperativeHandle(ref, () => ({ clear: reload }), [])

  const source = path ? { path } : service ? { service } : container ? { container } : null
  const empty = <Empty description={$gettext('No logs available')} className="m-auto" />
  if (!source && !title) return empty

  return (
    <ConfigProvider theme={darkTheme}>
      {source ? (
        <LogView
          key={[round, path, service, container].join('\n')}
          source={source}
          className={className}
          onClear={onClear}
          title={title}
          actions={actions}
          onReload={reload}
        />
      ) : (
        <div className={clsx(shellClass, className)}>
          <Flex wrap align="center" className={barClass}>
            {title}
            {actions}
          </Flex>
          {empty}
        </div>
      )}
    </ConfigProvider>
  )
}

interface ToolButtonProps extends Pick<ButtonProps, 'icon' | 'onClick'> {
  label: string
  /** 放不下时只显示图标 */
  compact: boolean
  active?: boolean
}

function ToolButton({ label, compact, active, ...props }: ToolButtonProps) {
  return (
    <Button
      size="small"
      {...(active ? { color: 'primary', variant: 'filled' } : { type: 'text' })}
      title={compact ? label : undefined}
      aria-label={label}
      {...props}
    >
      {compact ? undefined : label}
    </Button>
  )
}

function LogStatus({ engine }: { engine: LogEngine }) {
  const status = useStore(engine.store, (state) => state.status)
  const [badge, text] = {
    connected: ['success', $gettext('Connected')] as const,
    connecting: ['processing', $gettext('Connecting...')] as const,
    error: ['error', $gettext('Connection failed, retrying...')] as const,
    ended: ['default', $gettext('Log output has ended')] as const,
  }[status]
  return (
    <span title={text}>
      <Badge status={badge} />
    </span>
  )
}

function LogTopBar({ engine }: { engine: LogEngine }) {
  const loading = useStore(engine.store, (state) => state.loadingOlder)
  const ended = useStore(engine.store, (state) => state.loadedOlder && !state.hasMore)
  if (!loading && !ended) return null
  return (
    <Tag className="absolute top-2 left-1/2 z-1 -translate-x-1/2 bg-bg-elevated">
      {loading ? <Spin size="small" /> : $gettext('No more logs')}
    </Tag>
  )
}

/** 首屏加载失败或实时跟踪连不上时说明原因 */
function LogErrorBar({ engine }: { engine: LogEngine }) {
  const { error, disconnected, status } = useStore(engine.store)
  if (!error && !disconnected) return null
  return (
    <Flex
      wrap
      align="center"
      gap="small"
      className="shrink-0 border-b border-border-default bg-error-subtle px-3 py-1.5"
    >
      <span className="text-error">{error || $gettext('WebSocket connection failed')}</span>
      {!error && (
        <span className="text-text-secondary">
          {$gettext('If logs cannot be loaded, please disable ad blockers!')}
        </span>
      )}
      <Button
        size="small"
        className="ms-auto"
        loading={status === 'connecting'}
        onClick={() => engine.retry()}
      >
        {$gettext('Retry Now')}
      </Button>
    </Flex>
  )
}

interface LogEndedBarProps {
  engine: LogEngine
  onReload: () => void
}

/** 容器停止等原因使跟踪结束后，可手动重新加载 */
function LogEndedBar({ engine, onReload }: LogEndedBarProps) {
  const { status, endReason } = useStore(engine.store)
  if (status !== 'ended') return null
  return (
    <Flex
      wrap
      align="center"
      gap="small"
      className="shrink-0 border-b border-border-default px-3 py-1.5"
    >
      <span className="text-text-secondary">{endReason || $gettext('Log output has ended')}</span>
      <Button size="small" className="ms-auto" onClick={onReload}>
        {$gettext('Refresh')}
      </Button>
    </Flex>
  )
}

interface PausedButtonsProps {
  engine: LogEngine
  /** 暂停时下一条新行的 id */
  since: number
  onTop: () => void
  onResume: () => void
}

/** 往上翻看后出现，可到开头或回到最新 */
function PausedButtons({ engine, since, onTop, onResume }: PausedButtonsProps) {
  const count = useStore(engine.store, (state) => state.nextId - since)
  return (
    <Flex gap="small" className="absolute bottom-3 left-1/2 -translate-x-1/2">
      <Button shape="round" size="small" icon={<ArrowUpOutlined />} onClick={onTop}>
        {$gettext('Jump to Top')}
      </Button>
      <Button
        type="primary"
        shape="round"
        size="small"
        icon={<ArrowDownOutlined />}
        onClick={onResume}
      >
        {count
          ? $ngettext('%{ count } new line', '%{ count } new lines', count, { count })
          : $gettext('Jump to Bottom')}
      </Button>
    </Flex>
  )
}

interface LogViewProps {
  source: LogSource
  className: string
  onClear?: () => unknown
  title?: ReactNode
  actions?: ReactNode
  onReload: () => void
}

function LogView({ source, className, onClear, title, actions, onReload }: LogViewProps) {
  const { isMobile } = useResponsive()
  const [engine] = useState(() => new LogEngine(source))
  useRetained(() => engine.start())

  const shellRef = useRef<HTMLDivElement>(null)
  const linesRef = useRef<LogLinesHandle>(null)
  const [isFullscreen, { toggleFullscreen }] = useFullscreen(shellRef)
  const px = usePx()
  const compact = (useSize(shellRef)?.width ?? 0) < px(640)
  const [fontSize = px(13), setFontSize] = useLocalStorageState<number>('realtime-log-font-size', {
    listenStorageChange: true,
  })
  const [wrap, setWrap] = useLocalStorageState('log-wrap-lines', {
    defaultValue: isMobile,
    listenStorageChange: true,
  })
  // 暂停跟随时下一条新行的 id，跟随中为 null
  const [pausedAt, setPausedAt] = useState<number | null>(null)
  const [searching, setSearching] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [matchedId, setMatchedId] = useState<number | null>(null)
  const following = pausedAt === null

  const setFollowing = (next: boolean) => {
    const { nextId } = engine.store.getState()
    setPausedAt((prev) => (next ? null : (prev ?? nextId)))
  }

  const handleMatch = (id: number | null) => {
    setMatchedId(id)
    if (id === null) return
    setFollowing(false)
    linesRef.current!.scrollToCenter(id)
  }

  const closeSearch = () => {
    setSearching(false)
    setKeyword('')
    setMatchedId(null)
  }

  const handleDownload = () => {
    window.open('/api/file/download?path=' + encodeURIComponent(source.path!))
  }

  const handleCopy = async () => {
    const { lines } = engine.store.getState()
    if (!lines.length) return
    await copyText(lines.map((line) => line.text).join('\n'))
  }

  return (
    <div ref={shellRef} className={clsx(shellClass, className)}>
      <Flex wrap align="center" className={barClass}>
        {title ?? (
          <Flex align="center" gap="small" className="min-w-28 flex-1">
            <LogStatus engine={engine} />
            <span className="truncate font-mono text-text-secondary">
              {source.path ?? source.service ?? source.container}
            </span>
          </Flex>
        )}
        {/* 放不下时整组换行，避免标题被挤没 */}
        <Flex wrap align="center" className="ms-auto gap-1">
          <ToolButton
            icon={<SearchOutlined />}
            label={$gettext('Search')}
            compact={compact}
            active={searching}
            onClick={() => (searching ? closeSearch() : setSearching(true))}
          />
          <ToolButton
            icon={<CopyOutlined />}
            label={$gettext('Copy')}
            compact={compact}
            onClick={() => void handleCopy()}
          />
          {source.path && (
            <ToolButton
              icon={<DownloadOutlined />}
              label={$gettext('Download')}
              compact={compact}
              onClick={handleDownload}
            />
          )}
          {onClear && (
            <ConfirmDialog
              type="danger"
              placement="bottomRight"
              content={$gettext('Are you sure you want to clear the log?')}
              // 挂在日志外壳内，全屏时才可见
              getPopupContainer={() => shellRef.current!}
              onConfirm={onClear}
            >
              <AppButton
                type="text"
                size="small"
                icon={<DeleteOutlined />}
                title={$gettext('Clear Log')}
              >
                {compact ? undefined : $gettext('Clear')}
              </AppButton>
            </ConfirmDialog>
          )}
          <Popover
            trigger="click"
            placement="bottomRight"
            getPopupContainer={() => shellRef.current!}
            content={
              <div className="grid grid-cols-[auto_auto] items-center gap-x-6 gap-y-3">
                <span>{$gettext('Word Wrap')}</span>
                <Switch size="small" className="justify-self-end" value={wrap} onChange={setWrap} />
                <span>{$gettext('Font Size')}</span>
                <InputNumber
                  size="small"
                  mode="spinner"
                  className="w-24"
                  min={10}
                  max={24}
                  value={fontSize}
                  onChange={(value) => value !== null && setFontSize(value)}
                />
              </div>
            }
          >
            <ToolButton icon={<FontSizeOutlined />} label={$gettext('Display')} compact={compact} />
          </Popover>
          <ToolButton
            icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
            label={isFullscreen ? $gettext('Exit Fullscreen') : $gettext('Fullscreen')}
            compact={compact}
            onClick={toggleFullscreen}
          />
          {actions}
        </Flex>
      </Flex>

      {searching && (
        <LogSearch
          engine={engine}
          keyword={keyword}
          onKeywordChange={setKeyword}
          matchedId={matchedId}
          onMatch={handleMatch}
          onClose={closeSearch}
        />
      )}
      <LogErrorBar engine={engine} />
      <LogEndedBar engine={engine} onReload={onReload} />

      <div className="relative flex min-h-0 flex-1 flex-col">
        <LogTopBar engine={engine} />
        <LogLines
          ref={linesRef}
          engine={engine}
          fontSize={fontSize}
          wrap={wrap}
          following={following}
          onFollowingChange={setFollowing}
          keyword={keyword}
          matchedId={matchedId}
        />
      </div>

      {pausedAt !== null && (
        <PausedButtons
          engine={engine}
          since={pausedAt}
          onTop={() => linesRef.current!.scrollToTop()}
          onResume={() => setFollowing(true)}
        />
      )}
    </div>
  )
}
