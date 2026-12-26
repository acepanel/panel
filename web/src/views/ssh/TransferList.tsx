import {
  ArrowRightOutlined,
  CheckCircleFilled,
  ClockCircleOutlined,
  CloseCircleFilled,
  CloseOutlined,
  ReloadOutlined,
  StopOutlined,
  SwapOutlined,
} from '@ant-design/icons'
import { Button, Card, Progress } from 'antd'
import clsx from 'clsx'
import { useEffect, useRef, type ReactNode } from 'react'
import { useStore } from 'zustand'

import { formatBytes, formatSpeed, getFilename } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import type { SftpQueue, Transfer } from './sftpQueue'

const statusIcons: Record<Transfer['status'], ReactNode> = {
  waiting: <ClockCircleOutlined className="text-text-secondary" />,
  running: <SwapOutlined className="text-text-secondary" />,
  success: <CheckCircleFilled className="text-success" />,
  error: <CloseCircleFilled className="text-error" />,
  cancelled: <StopOutlined className="text-text-tertiary" />,
}

interface TransferListProps {
  queue: SftpQueue
  hostLabel: (id: number) => string
}

/** 传输队列，没有任务时不显示 */
export default function TransferList({ queue, hostLabel }: TransferListProps) {
  const transfers = useStore(queue.store, (state) => state.transfers)
  if (!transfers.length) return null

  const failed = transfers.filter(({ status }) => status === 'error').map(({ id }) => id)

  return (
    <Card
      className="shrink-0"
      classNames={{ body: 'cus-scroll-y max-h-40 py-2' }}
      title={`${$gettext('Transfer Queue')} (${transfers.length})`}
      extra={
        <>
          {failed.length > 1 && (
            <Button type="text" size="small" onClick={() => queue.retry(failed)}>
              {`${$gettext('Retry')} (${failed.length})`}
            </Button>
          )}
          <Button type="text" size="small" onClick={() => queue.clearFinished()}>
            {$gettext('Clear Finished')}
          </Button>
        </>
      }
    >
      {transfers.map((item) => (
        <TransferRow
          key={item.id}
          item={item}
          from={hostLabel(item.srcId)}
          to={hostLabel(item.dstId)}
          onCancel={() => queue.cancel(item.id)}
          onRetry={() => queue.retry([item.id])}
        />
      ))}
    </Card>
  )
}

interface TransferRowProps {
  item: Transfer
  from: string
  to: string
  onCancel: () => void
  onRetry: () => void
}

function TransferRow({ item, from, to, onCancel, onRetry }: TransferRowProps) {
  const { status, total, transferred, speed, errorMsg } = item
  const rowRef = useRef<HTMLDivElement>(null)
  const running = status === 'running'
  const savedName = getFilename(item.dstPath)
  const percent = total ? Math.min(100, Math.round((transferred / total) * 100)) : 0
  const detail = {
    waiting: $gettext('Waiting'),
    running: `${percent}% · ${formatSpeed(speed)}`,
    success: formatBytes(total),
    error: errorMsg,
    cancelled: $gettext('Cancelled'),
  }[status]
  const pending = running || status === 'waiting'

  // 队列超出可视高度时跟随正在传输的一项
  useEffect(() => {
    if (running) rowRef.current?.scrollIntoView({ block: 'nearest' })
  }, [running])

  return (
    <div ref={rowRef} className="flex min-h-8 items-center gap-x-2 max-md:flex-wrap">
      {statusIcons[status]}
      <span
        className="truncate max-md:flex-1 md:w-1/5 md:shrink-0"
        title={`${item.srcPath} -> ${item.dstPath}`}
      >
        {item.name}
        {savedName !== item.name && <span className="ms-2 text-text-secondary">→ {savedName}</span>}
      </span>
      {/* 手机上换到第二行 */}
      <div className="flex items-center gap-x-2 max-md:order-1 max-md:w-full md:contents">
        <span className="truncate text-text-secondary md:w-1/5 md:shrink-0">
          {from} <ArrowRightOutlined className="text-xs" /> {to}
        </span>
        {running && <Progress className="min-w-15 flex-1" percent={percent} showInfo={false} />}
      </div>
      <span
        className={clsx(
          'ms-auto max-w-1/2 shrink-0 truncate tabular-nums md:min-w-36 md:text-end',
          status === 'error'
            ? 'text-error max-md:order-1 max-md:w-full max-md:max-w-none max-md:break-all max-md:whitespace-normal'
            : 'text-text-secondary',
        )}
        title={errorMsg}
      >
        {detail}
      </span>
      {/* 完成后仍占位，各行右侧对齐 */}
      <span className="w-6 shrink-0">
        {status !== 'success' && (
          <Button
            type="text"
            size="small"
            icon={pending ? <CloseOutlined /> : <ReloadOutlined />}
            title={pending ? $gettext('Cancel') : $gettext('Retry')}
            onClick={pending ? onCancel : onRetry}
          />
        )}
      </span>
    </div>
  )
}
