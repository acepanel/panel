import {
  Card,
  Descriptions,
  Flex,
  Popover,
  Progress,
  Skeleton,
  Typography,
  type DescriptionsProps,
} from 'antd'
import clsx from 'clsx'
import { lazy, Suspense, type ReactNode } from 'react'

import LoadError from '@/components/system/LoadError'
import { usePx } from '@/design/scale'
import { useResponsive } from '@/hooks/useResponsive'
import { formatBytes, formatPercent } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import { useRealtime, type RealtimeSource } from './hooks/useRealtime'
import type { Realtime } from './types'

// 表格体积大，打开气泡时才加载
const TopProcesses = lazy(() => import('./TopProcesses'))

const gridClass = 'grid gap-4 md:grid-cols-[repeat(auto-fit,minmax(11.5rem,1fr))] md:gap-y-5'

const statusOf = (percent: number) => {
  if (percent >= 90) return { color: 'var(--color-error-solid)', text: $gettext('Running blocked') }
  if (percent >= 80)
    return { color: 'var(--color-warning-solid)', text: $gettext('Running slowly') }
  if (percent >= 70) return { color: 'var(--color-brand)', text: $gettext('Running normally') }
  return { color: 'var(--color-brand)', text: $gettext('Running smoothly') }
}

/** 单位相同时只写一次 */
const formatUsage = (used: number, total: number) => {
  const [value, unit] = formatBytes(used).split(' ')
  const text = formatBytes(total)
  return `${text.endsWith(` ${unit}`) ? value : `${value} ${unit}`} / ${text}`
}

/** 详情里的一项，以名称作键 */
const item = (label: string, children: ReactNode, span?: 'filled') => ({
  key: label,
  label,
  children,
  span,
})

export default function ResourceOverview(source: RealtimeSource) {
  const { data, error, refetch } = useRealtime(source)

  const renderGauges = () => {
    if (data) return <Gauges data={data} />
    if (error) return <LoadError error={error} onRetry={refetch} />
    return <GaugesSkeleton />
  }

  return (
    <Card variant="borderless" title={$gettext('Resource Overview')}>
      {renderGauges()}
    </Card>
  )
}

function Gauges({ data: { cpus, percent, percents, load, mem, disk_usage } }: { data: Realtime }) {
  const cores = cpus.reduce((sum, cpu) => sum + cpu.cores, 0)
  const loadPercent = (value: number) => (value / cores) * 100
  const loadGauge = loadPercent(load.load1)
  const loadText = (value: number) => `${formatPercent(loadPercent(value))}% / ${value}`

  return (
    <div className={gridClass}>
      <Gauge
        title={$gettext('Load Status')}
        percent={loadGauge}
        note={statusOf(Math.round(loadGauge)).text}
        items={[
          item($gettext('Last 1 minute'), loadText(load.load1)),
          item($gettext('Last 5 minutes'), loadText(load.load5)),
          item($gettext('Last 15 minutes'), loadText(load.load15)),
        ]}
      />
      <Gauge
        title="CPU"
        percent={percent}
        note={`${cores} ${$gettext('cores')}`}
        top="cpu"
        items={[
          item($gettext('Model'), cpus[0]?.modelName, 'filled'),
          item($gettext('CPU Count'), new Set(cpus.map((cpu) => cpu.physicalId)).size),
          item($gettext('Cores'), cores),
          item($gettext('Cache'), formatBytes((cpus[0]?.cacheSize ?? 0) * 1024), 'filled'),
          ...cpus.map(({ cpu, mhz }) =>
            item(`CPU-${cpu}`, `${formatPercent(percents[cpu])}% / ${mhz} MHz`),
          ),
        ]}
      />
      <Gauge
        title={$gettext('Memory')}
        percent={mem.usedPercent}
        note={formatUsage(mem.used, mem.total)}
        top="memory"
        items={[
          item($gettext('Physical Memory Size'), formatBytes(mem.total)),
          item($gettext('Physical Memory Used'), formatBytes(mem.used)),
          item($gettext('Physical Memory Available'), formatBytes(mem.available)),
          item($gettext('Free'), formatBytes(mem.free)),
          item($gettext('Active'), formatBytes(mem.active)),
          item($gettext('Inactive'), formatBytes(mem.inactive)),
          item($gettext('Shared'), formatBytes(mem.shared)),
          item('buffers/cached', `${formatBytes(mem.buffers)} / ${formatBytes(mem.cached)}`),
          item($gettext('Committed'), formatBytes(mem.committedAS)),
          item($gettext('Commit Limit'), formatBytes(mem.commitLimit)),
          item($gettext('SWAP Size'), formatBytes(mem.swapTotal)),
          // 接口另有的 swap 字段在 LXC 中是宿主机的值
          item($gettext('SWAP Used'), formatBytes(mem.swapTotal - mem.swapFree)),
        ]}
      />
      {disk_usage?.map((disk) => (
        <Gauge
          key={disk.path}
          title={disk.path}
          percent={disk.usedPercent}
          note={formatUsage(disk.used, disk.total)}
          items={[
            item($gettext('Mount Point'), disk.path),
            item($gettext('File System'), disk.fstype),
            item($gettext('Inodes Usage'), `${formatPercent(disk.inodesUsedPercent)}%`),
            item($gettext('Inodes Total'), disk.inodesTotal),
            item($gettext('Inodes Used'), disk.inodesUsed),
            item($gettext('Inodes Available'), disk.inodesFree),
          ]}
        />
      ))}
    </div>
  )
}

interface GaugeProps {
  title: string
  percent: number
  note: ReactNode
  items: DescriptionsProps['items']
  /** 在详情上方列出占用最高的进程 */
  top?: 'cpu' | 'memory'
}

/** 桌面为圆环，手机为一行进度条，悬停或点击显示详情 */
function Gauge({ title, percent, note, items, top }: GaugeProps) {
  const { isMobile } = useResponsive()
  const px = usePx()
  const value = Math.round(percent)
  const progress = {
    status: 'normal',
    percent: value,
    strokeColor: statusOf(value).color,
    // 负载可以超过 100%
    format: () => `${value}%`,
  } as const
  const noteText = (
    <Typography.Text type="secondary" className="text-xs whitespace-nowrap tabular-nums">
      {note}
    </Typography.Text>
  )

  return (
    <Popover
      destroyOnHidden
      placement="bottom"
      trigger={isMobile ? 'click' : 'hover'}
      mouseEnterDelay={0.3}
      content={
        <div
          className={clsx(
            'max-h-[50vh] max-w-[calc(100vw-3.5rem)] cus-scroll-y md:max-h-[clamp(17rem,100vh-32rem,27.5rem)]',
            top ? 'w-165' : 'w-80',
          )}
        >
          {top && (
            // 加载时与 5 行的表格同高，减少移位
            <div className="mb-4 has-[.ant-skeleton]:min-h-66.25">
              <Suspense fallback={<Skeleton active paragraph={{ rows: 5 }} />}>
                <TopProcesses type={top} />
              </Suspense>
            </div>
          )}
          <Descriptions
            bordered
            size="small"
            column={top && !isMobile ? 2 : 1}
            classNames={{ label: 'whitespace-nowrap' }}
            items={items}
          />
        </div>
      }
    >
      {isMobile ? (
        <div className="cursor-pointer">
          <Flex justify="space-between" gap="small">
            <span className="truncate">{title}</span>
            {noteText}
          </Flex>
          <Progress {...progress} />
        </div>
      ) : (
        <Flex align="center" className="min-w-0 cursor-pointer gap-3.5">
          <Progress type="circle" size={px(76)} strokeWidth={8} {...progress} />
          <Flex vertical className="min-w-0">
            <span className="truncate font-semibold">{title}</span>
            {noteText}
          </Flex>
        </Flex>
      )}
    </Popover>
  )
}

function GaugesSkeleton() {
  const { isMobile } = useResponsive()
  const px = usePx()

  return (
    <div className={gridClass}>
      {[1, 2, 3, 4].map((key) =>
        isMobile ? (
          <Skeleton key={key} active title={false} paragraph={{ rows: 2 }} />
        ) : (
          <Flex key={key} align="center" className="h-19">
            <Skeleton.Avatar active size={px(76)} />
          </Flex>
        ),
      )}
    </div>
  )
}
