import { ArrowLeftOutlined, ArrowRightOutlined } from '@ant-design/icons'
import { ConfigProvider, Flex, Segmented } from 'antd'
import clsx from 'clsx'
import { useState } from 'react'

import ssh from '@/api/panel/ssh'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import { useAntdTheme } from '@/design'
import { useResponsive } from '@/hooks/useResponsive'
import { useRetained } from '@/hooks/useRetained'
import { useThemeStore, type ConflictItem } from '@/stores'
import { generateRandomString } from '@/utils/common'
import { dirname, getFilename, joinPath, uniqueNames } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'
import ConflictModal from '@/views/file/ConflictModal'

import { LOCAL_HOST_ID } from './HostList'
import SftpBrowser, { type SftpFile, type SftpLocation } from './SftpBrowser'
import { SftpQueue, type NewTransfer } from './sftpQueue'
import TransferList from './TransferList'

interface HostOption {
  label: string
  value: number
}

type Side = 'left' | 'right'

const rootOf = (hostId: number): SftpLocation => ({ hostId, path: '/', selected: [] })

export default function SftpPanel({ hosts }: { hosts: HostOption[] }) {
  // 文件接口以 0 表示本机
  const options = hosts.map(({ label, value }) => ({
    label,
    value: value === LOCAL_HOST_ID ? 0 : value,
  }))
  const { isMobile } = useResponsive()
  const [activeSide, setActiveSide] = useState<Side>('left')
  const [panes, setPanes] = useState(() => ({
    left: rootOf(0),
    right: rootOf(options.find(({ value }) => value !== 0)?.value ?? 0),
  }))
  const [queue] = useState(() => new SftpQueue())
  // 标签页隐藏时继续传输
  useRetained(() => () => queue.dispose())

  const hostLabel = (id: number) => options.find(({ value }) => value === id)?.label ?? `#${id}`

  // 只有一侧能有选中项，由此确定传输方向
  const update = (side: Side, value: SftpLocation) =>
    setPanes((prev) => {
      const next = { ...prev, [side]: value }
      const other = side === 'left' ? 'right' : 'left'
      if (value.selected.length) next[other] = { ...next[other], selected: [] }
      return next
    })

  const clearSelection = () =>
    setPanes(({ left, right }) => ({
      left: { ...left, selected: [] },
      right: { ...right, selected: [] },
    }))

  return (
    // 与标签栏左右对齐
    <Flex vertical gap="small" className="h-full px-2 pb-2">
      {isMobile && (
        <Segmented
          block
          value={activeSide}
          options={(['left', 'right'] as const).map((side) => ({
            value: side,
            label: (
              <>
                <div className="truncate">{hostLabel(panes[side].hostId)}</div>
                <div className="truncate pb-1 text-xs text-text-tertiary">{panes[side].path}</div>
              </>
            ),
          }))}
          onChange={setActiveSide}
        />
      )}
      <div className="flex min-h-0 flex-1 gap-2">
        {(['left', 'right'] as const).map((side) => (
          <div
            key={side}
            // 手机上两栏都保持挂载，切换不丢列表
            className={clsx('min-w-0 flex-1', isMobile && side !== activeSide && 'hidden')}
          >
            <SftpBrowser
              hosts={options}
              value={panes[side]}
              onChange={(value) => update(side, value)}
            />
          </div>
        ))}
      </div>
      <TransferBar
        queue={queue}
        source={panes.right.selected.length ? 'right' : 'left'}
        panes={panes}
        hostLabel={hostLabel}
        onAdded={clearSelection}
      />
      <TransferList queue={queue} hostLabel={hostLabel} />
    </Flex>
  )
}

interface TransferBarProps {
  queue: SftpQueue
  source: Side
  panes: Record<Side, SftpLocation>
  hostLabel: (id: number) => string
  onAdded: () => void
}

/** 写明从哪传到哪，目标已有同名文件时先询问 */
function TransferBar({ queue, source, panes, hostLabel, onAdded }: TransferBarProps) {
  const panelTheme = useAntdTheme(useThemeStore((state) => state.darkMode))
  const [asking, setAsking] = useState<{ items: NewTransfer[]; conflicts: ConflictItem[] }>()
  const toRight = source === 'left'
  const from = panes[source]
  const to = toRight ? panes.right : panes.left
  const count = from.selected.length
  const dirCount = from.selected.filter((file) => file.is_dir).length
  const sameDir = from.hostId === to.hostId && from.path === to.path

  const enqueue = (items: NewTransfer[]) => {
    if (items.length) queue.add(items)
    onAdded()
  }

  const handleTransfer = async () => {
    const items = from.selected.map(({ name, size, is_dir }): NewTransfer => ({
      id: generateRandomString(8),
      name,
      srcId: from.hostId,
      srcPath: joinPath(from.path, name),
      dstId: to.hostId,
      dstPath: joinPath(to.path, name),
      total: is_dir ? 0 : size,
    }))
    const existing = await queryClient.fetchQuery<SftpFile[] | null>({
      queryKey: ['ssh', 'listFiles', to.hostId, to.path],
      queryFn: () => ssh.listFiles(to.hostId, to.path),
      staleTime: 0,
    })
    const names = new Set(existing?.map(({ name }) => name))
    const occupied = items.filter(({ name }) => names.has(name))
    if (!occupied.length) return enqueue(items)

    const newNames = await uniqueNames(
      occupied.map(({ dstPath }) => dstPath),
      items.map(({ dstPath }) => dstPath),
      async (paths) => paths.map((path) => names.has(getFilename(path))),
    )
    setAsking({
      items,
      conflicts: occupied.map(({ id, name, dstPath }, index) => ({
        id,
        name,
        target: dstPath,
        newName: newNames[index]!,
        action: 'rename',
      })),
    })
  }

  const handleResolve = (resolved: ConflictItem[] | null) => {
    setAsking(undefined)
    if (!asking || !resolved) return
    enqueue(
      asking.items.flatMap((item) => {
        const conflict = resolved.find(({ id }) => id === item.id)
        if (conflict?.action === 'skip') return []
        if (conflict?.action !== 'rename') return [item]
        return [{ ...item, dstPath: joinPath(dirname(item.dstPath), conflict.newName) }]
      }),
    )
  }

  const locationOf = ({ hostId, path }: SftpLocation) => (
    <span className="truncate" title={path}>
      <span className="text-text-secondary">{hostLabel(hostId)}</span> {path}
    </span>
  )

  return (
    <Flex align="center" gap="medium" className="shrink-0 max-md:flex-col max-md:items-stretch">
      <Flex align="center" gap="small" className="min-w-0 flex-1 md:justify-end">
        {count === 0 ? (
          <span className="text-text-tertiary">{$gettext('Please select files to transfer')}</span>
        ) : sameDir ? (
          <span className="text-warning">
            {$gettext('Source and destination are the same directory')}
          </span>
        ) : (
          <>
            {locationOf(from)}
            <ArrowRightOutlined className="shrink-0 text-xs text-text-tertiary" />
            {locationOf(to)}
          </>
        )}
      </Flex>
      <ConfirmDialog
        title={$gettext('Transfer Directories')}
        content={$gettext(
          'The selection contains %{ count } directory(ies), which will be transferred recursively and may take a long time. For large directories, compressing before transferring is recommended. Continue?',
          { count: dirCount },
        )}
        placement="topRight"
        disabled={dirCount === 0 || sameDir}
        onConfirm={handleTransfer}
      >
        <AppButton
          type="primary"
          disabled={count === 0 || sameDir}
          icon={toRight ? <ArrowRightOutlined /> : <ArrowLeftOutlined />}
          onClick={dirCount > 0 ? undefined : handleTransfer}
        >
          {toRight ? $gettext('Transfer to right') : $gettext('Transfer to left')}
          {count > 0 && ` (${count})`}
        </AppButton>
      </ConfirmDialog>
      {/* 弹窗跟随面板主题 */}
      <ConfigProvider theme={panelTheme}>
        <ConflictModal items={asking?.conflicts ?? []} onResolve={handleResolve} />
      </ConfigProvider>
    </Flex>
  )
}
