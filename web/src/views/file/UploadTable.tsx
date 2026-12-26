import { Button, Flex, Progress, Tag, Typography } from 'antd'
import clsx from 'clsx'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

import Popselect from '@/components/common/Popselect'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import RowActions from '@/components/system/RowActions'
import { useResponsive } from '@/hooks/useResponsive'
import {
  FINISHED,
  selectUploadStats,
  STARTABLE,
  useUploadStore,
  type UploadItem,
  type UploadPriority,
  type UploadStatus,
} from '@/stores'
import { formatBytes, formatSpeed, getFilename } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

const priorities = (): Record<UploadPriority, string> => ({
  high: $gettext('High'),
  normal: $gettext('Normal'),
  low: $gettext('Low'),
})

const priorityOptions = () =>
  Object.entries(priorities()).map(([value, label]) => ({ label, value: value as UploadPriority }))

const statuses = (): Record<UploadStatus, { label: string; color?: string }> => ({
  waiting: { label: $gettext('Queued') },
  uploading: { label: $gettext('Uploading'), color: 'blue' },
  paused: { label: $gettext('Paused') },
  done: { label: $gettext('Completed'), color: 'green' },
  error: { label: $gettext('Failed'), color: 'red' },
  skipped: { label: $gettext('Skipped') },
})

const progressStatus = (status: UploadStatus) => {
  if (status === 'error') return 'exception'
  if (status === 'done') return 'success'
  return status === 'uploading' ? 'active' : 'normal'
}

const percentOf = ({ status, size, loaded }: UploadItem) => {
  if (status === 'done') return 100
  return size ? Math.min(100, Math.floor((loaded / size) * 100)) : 0
}

/** 文件名，改名上传时附新名称，失败时附原因 */
function FileName({ row, showSize }: { row: UploadItem; showSize?: boolean }) {
  const uploadName = getFilename(row.target)
  return (
    <>
      <Flex align="baseline" justify="space-between" gap="small">
        <div className="truncate" title={row.target}>
          {row.name}
          {uploadName !== getFilename(row.name) && (
            <Typography.Text type="secondary" className="ms-2">
              → {uploadName}
            </Typography.Text>
          )}
        </div>
        {showSize && (
          <Typography.Text type="secondary" className="text-xs whitespace-nowrap tabular-nums">
            {formatBytes(row.size)}
          </Typography.Text>
        )}
      </Flex>
      {row.error && (
        <div className="truncate text-xs text-error" title={row.error}>
          {row.error}
        </div>
      )}
    </>
  )
}

function FileProgress({ row }: { row: UploadItem }) {
  return (
    <Progress
      size="small"
      className="flex"
      percent={percentOf(row)}
      status={progressStatus(row.status)}
      format={(percent) => `${percent}%`}
    />
  )
}

function FileStatus({ row }: { row: UploadItem }) {
  const { label, color } = statuses()[row.status]
  return (
    <Flex align="center" gap="small" className="shrink-0 whitespace-nowrap">
      {/* 手机上只显示速度，给进度条让出宽度 */}
      <Tag color={color} className={clsx(row.status === 'uploading' && 'max-md:hidden')}>
        {label}
      </Tag>
      {row.status === 'uploading' && (
        <Typography.Text type="secondary" className="text-xs tabular-nums">
          {row.speed ? formatSpeed(row.speed) : $gettext('Preparing...')}
        </Typography.Text>
      )}
    </Flex>
  )
}

const ENDED = new Set<UploadStatus>([...FINISHED, 'error'])

const isChanged = (row: UploadItem, previous: UploadItem) => row !== previous

interface UploadTableProps {
  items: UploadItem[]
  onClose: () => void
}

/** 上传队列，下方为汇总，勾选后换成批量操作 */
export default function UploadTable({ items, onClose }: UploadTableProps) {
  const { start, pause, remove, setPriority } = useUploadStore.getState()
  const { isMobile } = useResponsive()
  const [checked, setChecked] = useState<string[]>([])

  const ids = new Set(items.map((item) => item.id))
  const selected = checked.filter((id) => ids.has(id))

  const actions: DataTableColumn<UploadItem> = {
    title: $gettext('Actions'),
    key: 'actions',
    width: 140,
    render: (_, row) => (
      <RowActions
        actions={[
          STARTABLE.has(row.status) && {
            key: 'start',
            label: row.status === 'paused' ? $gettext('Continue') : $gettext('Retry'),
            onClick: () => start([row.id]),
          },
          (row.status === 'waiting' || row.status === 'uploading') && {
            key: 'pause',
            label: $gettext('Pause'),
            onClick: () => pause([row.id]),
          },
          {
            key: 'remove',
            label: ENDED.has(row.status) ? $gettext('Remove') : $gettext('Cancel'),
            danger: true,
            onClick: () => remove([row.id]),
          },
        ]}
      />
    ),
  }

  const columns: DataTableColumn<UploadItem>[] = isMobile
    ? [
        {
          key: 'file',
          minWidth: 200,
          render: (_, row) => (
            <>
              <FileName showSize row={row} />
              <Flex align="center" gap="small">
                <FileProgress row={row} />
                <FileStatus row={row} />
              </Flex>
            </>
          ),
        },
        actions,
      ]
    : [
        {
          title: $gettext('File'),
          key: 'name',
          minWidth: 180,
          render: (_, row) => <FileName row={row} />,
        },
        {
          title: $gettext('Size'),
          key: 'size',
          width: 90,
          align: 'end',
          render: (_, row) => formatBytes(row.size),
        },
        {
          title: $gettext('Progress'),
          key: 'loaded',
          width: 130,
          render: (_, row) => <FileProgress row={row} />,
        },
        {
          title: $gettext('Status'),
          key: 'status',
          width: 170,
          render: (_, row) => <FileStatus row={row} />,
        },
        {
          title: $gettext('Priority'),
          key: 'priority',
          width: 90,
          render: (_, row) =>
            FINISHED.has(row.status) ? (
              '-'
            ) : (
              <Popselect
                value={row.priority}
                options={priorityOptions()}
                onChange={(priority) => setPriority([row.id], priority)}
              >
                <Tag className="cursor-pointer hover:opacity-60">{priorities()[row.priority]}</Tag>
              </Popselect>
            ),
        },
        actions,
      ]

  return (
    <>
      <DataTable
        virtual
        rowKey="id"
        size="small"
        showHeader={!isMobile}
        scroll={{ y: '55vh' }}
        // 上传中频繁更新，只重渲染有变化的行
        columns={columns.map((column) => ({ ...column, shouldCellUpdate: isChanged }))}
        // 失败的排在最前，文件多时也能看到
        dataSource={items.toSorted(
          (a, b) => Number(b.status === 'error') - Number(a.status === 'error'),
        )}
        rowSelection={{
          selectedRowKeys: selected,
          onChange: (keys) => setChecked(keys as string[]),
        }}
      />
      {selected.length > 0 ? (
        <Flex wrap align="center" gap="small" className="min-h-8">
          {$gettext('%{n} selected', { n: selected.length })}
          <Button size="small" onClick={() => start(selected)}>
            {$gettext('Start')}
          </Button>
          <Button size="small" onClick={() => pause(selected)}>
            {$gettext('Pause')}
          </Button>
          <Popselect
            options={priorityOptions()}
            onChange={(priority) => setPriority(selected, priority)}
          >
            <Button size="small">{$gettext('Priority')}</Button>
          </Popselect>
          <Button size="small" danger onClick={() => remove(selected)}>
            {$gettext('Cancel')}
          </Button>
          <Button size="small" type="text" onClick={() => setChecked([])}>
            {$gettext('Deselect')}
          </Button>
        </Flex>
      ) : (
        <QueueFooter onClose={onClose} />
      )}
    </>
  )
}

/** 汇总与整队操作，按钮随队列状态变化 */
function QueueFooter({ onClose }: { onClose: () => void }) {
  const stats = useUploadStore(useShallow(selectUploadStats))
  const { start, pause, remove, clearFinished } = useUploadStore.getState()
  const active = stats.uploading + stats.waiting
  const unfinished = active + stats.paused

  const idsOf = (...targets: UploadStatus[]) =>
    useUploadStore
      .getState()
      .items.filter(({ status }) => targets.includes(status))
      .map(({ id }) => id)

  const running = [
    stats.uploading > 0 && $gettext('%{n} uploading', { n: stats.uploading }),
    stats.waiting > 0 && $gettext('%{n} queued', { n: stats.waiting }),
    stats.paused > 0 && $gettext('%{n} paused', { n: stats.paused }),
  ]
  const summary = [
    $gettext('%{n} in total', { n: stats.total }),
    ...running,
    stats.done > 0 && $gettext('%{n} completed', { n: stats.done }),
    stats.error > 0 && $gettext('%{n} failed', { n: stats.error }),
    stats.speed > 0 && formatSpeed(stats.speed),
  ]

  return (
    <Flex wrap align="center" justify="space-between" gap="small">
      <Flex wrap align="center" className="min-h-8 tabular-nums">
        <Typography.Text type="secondary">{summary.filter(Boolean).join(' · ')}</Typography.Text>
        {unfinished > 0 && stats.done + stats.skipped > 0 && (
          <Button type="link" size="small" onClick={clearFinished}>
            {$gettext('Clear Finished')}
          </Button>
        )}
      </Flex>
      <Flex wrap gap="small" className="ms-auto">
        {stats.error > 0 && (
          <Button type={unfinished ? 'default' : 'primary'} onClick={() => start(idsOf('error'))}>
            {$gettext('Retry')} ({stats.error})
          </Button>
        )}
        {active > 0 && <Button onClick={() => pause()}>{$gettext('Pause All')}</Button>}
        {stats.paused > 0 && (
          <Button type={active ? 'default' : 'primary'} onClick={() => start(idsOf('paused'))}>
            {$gettext('Start All')}
          </Button>
        )}
        {unfinished > 0 ? (
          <ConfirmDialog
            type="danger"
            placement="topRight"
            title={$gettext('Cancel Task')}
            content={running.filter(Boolean).join(' · ')}
            onConfirm={() => remove(idsOf('waiting', 'uploading', 'paused'))}
          >
            <AppButton danger>
              {$gettext('Cancel')} ({unfinished})
            </AppButton>
          </ConfirmDialog>
        ) : (
          <>
            <Button onClick={() => remove()}>{$gettext('Clear')}</Button>
            <Button type={stats.error ? 'default' : 'primary'} onClick={onClose}>
              {$gettext('Close')}
            </Button>
          </>
        )}
      </Flex>
    </Flex>
  )
}
