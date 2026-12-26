import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Alert, Card, Empty, Select, Spin, theme } from 'antd'
import clsx from 'clsx'
import dayjs from 'dayjs'
import { Fragment, useMemo, useState } from 'react'

import monitor from '@/api/panel/monitor'
import EChart from '@/components/common/EChart'
import TimeRangePicker from '@/components/common/TimeRangePicker'
import AppButton from '@/components/system/AppButton'
import LoadState from '@/components/system/LoadState'
import RefreshButton from '@/components/system/RefreshButton'
import TableToolbar from '@/components/system/TableToolbar'
import { useScale } from '@/design/scale'
import { useResponsive } from '@/hooks/useResponsive'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { toOptions } from '@/utils/options'
import { queryClient } from '@/utils/query'

import {
  busiestDevices,
  cpuChart,
  diskChart,
  loadChart,
  memoryChart,
  networkChart,
  statsOf,
  toOption,
  toTimeline,
  type Chart,
  type MonitorData,
} from './charts'

/** 预设时段起止日距今天的天数，近 7 天、30 天含今天 */
const presetDays = {
  today: [0, 0],
  yesterday: [1, 1],
  week: [6, 0],
  month: [29, 0],
} as const

type TimePreset = keyof typeof presetDays | 'custom'

type TimeRange = [start: number, end: number]

interface Period {
  preset: TimePreset
  customRange?: TimeRange
  /** 选择的时刻，再次选中同一项时重取 */
  at?: number
}

function getTimeRange({ preset, customRange }: Period): TimeRange {
  if (preset === 'custom') return customRange!
  const [start, end] = presetDays[preset]
  return [
    dayjs().subtract(start, 'day').startOf('day').valueOf(),
    dayjs().subtract(end, 'day').endOf('day').valueOf(),
  ]
}

export default function SystemView() {
  const [period, setPeriod] = useState<Period>({ preset: 'today' })

  const { data, error, isFetching, isPlaceholderData, refetch } = useQuery<MonitorData>({
    queryKey: ['monitor', 'list', period],
    queryFn: () => muteAlert(() => monitor.list(...getTimeRange(period))),
    placeholderData: keepPreviousData,
    // 固定的标签页返回时不重取，否则会丢失缩放范围
    staleTime: Infinity,
  })

  const renderCharts = () => {
    if (error || !data) return <LoadState error={error} onRetry={refetch} />
    if (!data.times) {
      return <Empty description={$gettext('No data')} />
    }
    return <Charts data={data} times={data.times} loading={isPlaceholderData} />
  }

  return (
    <>
      <DisabledAlert />
      {/* 抵消页面滚动区的内边距，贴住顶边 */}
      <div className="sticky -top-3 z-10 -mt-3 flow-root bg-bg-elevated pt-3 md:-top-4">
        <TableToolbar
          extra={
            <>
              <TimeRangePicker
                presets={[
                  { label: $gettext('Today'), value: 'today' },
                  { label: $gettext('Yesterday'), value: 'yesterday' },
                  { label: $gettext('Last 7 Days'), value: 'week' },
                  { label: $gettext('Last 30 Days'), value: 'month' },
                ]}
                value={period.preset}
                range={getTimeRange(period)}
                onChange={(preset, customRange) =>
                  setPeriod({ preset, customRange, at: Date.now() })
                }
              />
              <RefreshButton loading={isFetching} onClick={refetch} />
            </>
          }
        />
      </div>
      {renderCharts()}
    </>
  )
}

/** 停用后历史数据仍可查看，只提示不再采集 */
function DisabledAlert() {
  const queryKey = ['monitor', 'setting']
  const { data: setting } = useQuery({
    queryKey,
    queryFn: () => muteAlert(() => monitor.setting()),
  })
  if (!setting || setting.enabled) return null

  const handleEnable = async () => {
    await monitor.updateSetting({ ...setting, enabled: true })
    await queryClient.invalidateQueries({ queryKey })
    message.success($gettext('Enabled successfully'))
  }

  return (
    <Alert
      showIcon
      type="warning"
      className="mb-4"
      title={$gettext('Monitoring is disabled, no new data is being collected.')}
      action={
        <AppButton size="small" onClick={handleEnable}>
          {$gettext('Enable Monitoring')}
        </AppButton>
      }
    />
  )
}

interface ChartsProps {
  data: MonitorData
  times: string[]
  loading: boolean
}

function Charts({ data, times, loading }: ChartsProps) {
  // 未操作过筛选时显示流量最大的设备
  const [disks, setDisks] = useState<string[]>()
  const [nets, setNets] = useState<string[]>()

  const timeline = useMemo(() => toTimeline(times), [times])
  const shownDisks = useMemo(
    () =>
      disks ??
      busiestDevices(
        data.disk_io.map((disk) => ({
          name: disk.name,
          speeds: [disk.read_speed, disk.write_speed],
        })),
      ),
    [data, disks],
  )
  const shownNets = useMemo(
    () =>
      nets ?? busiestDevices(data.net.map((net) => ({ name: net.name, speeds: [net.tx, net.rx] }))),
    [data, nets],
  )
  const charts = useMemo(
    () => ({
      load: loadChart(data),
      cpu: cpuChart(data),
      memory: memoryChart(data),
    }),
    [data],
  )
  const disk = useMemo(() => diskChart(data, shownDisks), [data, shownDisks])
  const network = useMemo(() => networkChart(data, shownNets), [data, shownNets])
  const shared = { timeline, loading }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <ChartCard
        {...shared}
        className="lg:col-span-2"
        title={$gettext('Load')}
        chart={charts.load}
      />
      <ChartCard {...shared} title="CPU" chart={charts.cpu} />
      <ChartCard {...shared} title={$gettext('Memory')} chart={charts.memory} />
      <ChartCard
        {...shared}
        title={$gettext('Disk I/O')}
        chart={disk}
        devices={data.disk_io.map(({ name }) => name)}
        selected={shownDisks}
        onSelect={setDisks}
      />
      <ChartCard
        {...shared}
        title={$gettext('Network')}
        chart={network}
        devices={data.net.map(({ name }) => name)}
        selected={shownNets}
        onSelect={setNets}
      />
    </div>
  )
}

interface ChartCardProps {
  title: string
  chart: Chart
  timeline: ReturnType<typeof toTimeline>
  loading: boolean
  /** 可筛选的设备 */
  devices?: string[]
  selected?: string[]
  /** 清空时传 undefined，恢复缺省 */
  onSelect?: (names?: string[]) => void
  className?: string
}

function ChartCard({
  title,
  chart,
  timeline,
  loading,
  devices = [],
  selected,
  onSelect,
  className,
}: ChartCardProps) {
  const { token } = theme.useToken()
  const scale = useScale()
  const { isMobile } = useResponsive()
  const selectable = devices.length > 1
  const legendStart = selectable && !isMobile ? 140 : 0

  // 重复设置 option 会还原缩放范围
  const option = useMemo(
    () => toOption({ timeline, chart, token, scale, legendStart }),
    [timeline, chart, token, scale, legendStart],
  )

  return (
    <Card
      className={className}
      title={
        <div className="@container">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 @max-lg:py-2">
            {title}
            <ChartStats chart={chart} />
          </div>
        </div>
      }
    >
      <Spin spinning={loading}>
        <div className="relative">
          {selectable && (
            <Select
              mode="multiple"
              size="small"
              maxTagCount={0}
              maxTagPlaceholder={(items) => items.map(({ value }) => value).join(', ')}
              className="max-md:mb-2 max-md:w-full md:absolute md:start-0 md:top-0 md:z-1 md:w-32"
              aria-label={title}
              options={toOptions(devices)}
              value={selected}
              onChange={(names) => onSelect?.(names.length > 0 ? names : undefined)}
            />
          )}
          <EChart className="h-75" option={option} />
        </div>
      </Spin>
    </Card>
  )
}

/** 标题右侧的当前、平均与最大值，窄卡片里名称移到首行上方 */
function ChartStats({ chart: { stats, format } }: { chart: Chart }) {
  return (
    <div className="grid grid-cols-[repeat(4,auto)] gap-x-3 text-xs font-normal tabular-nums @max-lg:ms-auto">
      {stats.map(({ name, values }, index) => {
        const { current, average, max } = statsOf(values)
        return (
          <Fragment key={name ?? ''}>
            <span className="self-end text-text-tertiary">{name}</span>
            {[
              { label: $gettext('Current Value'), value: current },
              { label: $gettext('Average'), value: average },
              { label: $gettext('Maximum'), value: max },
            ].map(({ label, value }) => (
              <span
                key={label}
                className="flex justify-between gap-x-1 @max-lg:flex-col @max-lg:items-end"
              >
                <span className={clsx('text-text-tertiary', index > 0 && '@max-lg:hidden')}>
                  {label}
                </span>
                {format(value)}
              </span>
            ))}
          </Fragment>
        )
      })}
    </div>
  )
}
