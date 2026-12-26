import {
  ArrowDownOutlined,
  CaretRightOutlined,
  CopyOutlined,
  DeleteOutlined,
  DownloadOutlined,
  EnterOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  PauseOutlined,
  SearchOutlined,
  VerticalAlignTopOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from '@ant-design/icons'
import { useFullscreen, useLocalStorageState } from 'ahooks'
import { Badge, Button, ConfigProvider, Divider, Empty, Flex, Spin, Tag } from 'antd'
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
  ref?: Ref<LogHandle>
}

/** path、service、container 三选一 */
export default function RealtimeLog({
  path,
  service,
  container,
  className = 'h-[calc(100dvh-15.5rem)] min-h-75 max-md:h-[calc(100dvh-13rem)]',
  onClear,
  ref,
}: RealtimeLogProps) {
  const [round, setRound] = useState(0)
  const darkTheme = useAntdTheme(true)
  const reload = () => setRound((value) => value + 1)
  useImperativeHandle(ref, () => ({ clear: reload }), [])

  const source = path ? { path } : service ? { service } : container ? { container } : null
  if (!source) return <Empty description={$gettext('No logs available')} />

  return (
    <ConfigProvider theme={darkTheme}>
      <LogView
        key={[round, path, service, container].join('\n')}
        source={source}
        className={className}
        onClear={onClear}
        onReload={reload}
      />
    </ConfigProvider>
  )
}

interface ToolButtonProps {
  icon: ReactNode
  title: string
  active?: boolean
  onClick?: () => void
}

function ToolButton({ active, ...props }: ToolButtonProps) {
  return (
    <Button
      {...(active ? { color: 'primary', variant: 'filled' } : { type: 'text' })}
      className="max-md:w-7"
      {...props}
    />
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

interface NewLinesButtonProps {
  engine: LogEngine
  /** 暂停时下一条新行的 id */
  since: number
  onClick: () => void
}

function NewLinesButton({ engine, since, onClick }: NewLinesButtonProps) {
  const count = useStore(engine.store, (state) => state.nextId - since)
  if (!count) return null
  return (
    <Button
      type="primary"
      shape="round"
      size="small"
      icon={<ArrowDownOutlined />}
      className="absolute bottom-3 left-1/2 -translate-x-1/2"
      onClick={onClick}
    >
      {$ngettext('%{ count } new line', '%{ count } new lines', count, { count })}
    </Button>
  )
}

interface LogViewProps {
  source: LogSource
  className: string
  onClear?: () => unknown
  onReload: () => void
}

function LogView({ source, className, onClear, onReload }: LogViewProps) {
  const { isMobile } = useResponsive()
  const [engine] = useState(() => new LogEngine(source))
  useRetained(() => engine.start())

  const shellRef = useRef<HTMLDivElement>(null)
  const linesRef = useRef<LogLinesHandle>(null)
  const [isFullscreen, { toggleFullscreen }] = useFullscreen(shellRef)
  const px = usePx()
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
    <div
      ref={shellRef}
      className={clsx(
        'dark relative flex flex-col overflow-hidden rounded-md border border-border-default bg-bg-terminal text-text-primary [&:fullscreen]:rounded-none [&:fullscreen]:border-none',
        className,
      )}
    >
      <Flex
        wrap
        align="center"
        gap="small"
        className="shrink-0 border-b border-border-default px-3 py-1.5"
      >
        <LogStatus engine={engine} />
        {/* 放不下时按钮换行，避免标题被挤没 */}
        <span className="min-w-28 flex-1 truncate font-mono text-text-secondary">
          {source.path ?? source.service ?? source.container}
        </span>
        <Flex wrap align="center" className="ms-auto gap-0.5">
          <ToolButton
            icon={following ? <PauseOutlined /> : <CaretRightOutlined />}
            title={following ? $gettext('Pause Auto-scroll') : $gettext('Resume Auto-scroll')}
            active={following}
            onClick={() => setFollowing(!following)}
          />
          <ToolButton
            icon={<VerticalAlignTopOutlined />}
            title={$gettext('Jump to Top')}
            onClick={() => {
              setFollowing(false)
              linesRef.current!.scrollToTop()
            }}
          />
          <ToolButton
            icon={<SearchOutlined />}
            title={$gettext('Search')}
            active={searching}
            onClick={() => (searching ? closeSearch() : setSearching(true))}
          />
          <Divider orientation="vertical" className="max-md:hidden" />
          <ToolButton
            icon={<EnterOutlined />}
            title={wrap ? $gettext('Disable Line Wrap') : $gettext('Enable Line Wrap')}
            active={wrap}
            onClick={() => setWrap(!wrap)}
          />
          <ToolButton
            icon={<CopyOutlined />}
            title={$gettext('Copy All')}
            onClick={() => void handleCopy()}
          />
          {source.path && (
            <ToolButton
              icon={<DownloadOutlined />}
              title={$gettext('Download Log')}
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
                className="max-md:w-7"
                icon={<DeleteOutlined />}
                title={$gettext('Clear Log')}
              />
            </ConfirmDialog>
          )}
          <Divider orientation="vertical" className="max-md:hidden" />
          <ToolButton
            icon={<ZoomOutOutlined />}
            title={$gettext('Decrease Font Size')}
            onClick={() => setFontSize(Math.max(10, fontSize - 1))}
          />
          <ToolButton
            icon={<ZoomInOutlined />}
            title={$gettext('Increase Font Size')}
            onClick={() => setFontSize(Math.min(24, fontSize + 1))}
          />
          <Divider orientation="vertical" className="max-md:hidden" />
          <ToolButton
            icon={isFullscreen ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
            title={isFullscreen ? $gettext('Exit Fullscreen') : $gettext('Fullscreen')}
            onClick={toggleFullscreen}
          />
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
        <NewLinesButton engine={engine} since={pausedAt} onClick={() => setFollowing(true)} />
      )}
    </div>
  )
}
