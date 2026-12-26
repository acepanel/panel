import { useQuery } from '@tanstack/react-query'
import { Card, Flex, Statistic } from 'antd'
import type { EChartsCoreOption } from 'echarts/core'

import systemctl from '@/api/panel/systemctl'
import DataTable from '@/components/system/DataTable'
import LoadState from '@/components/system/LoadState'
import { useServiceRunning } from '@/hooks/useServiceRunning'
import { formatDateTime } from '@/utils/common'
import { formatBytes, formatSpeed } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import EChart from './EChart'
import { byteAxis } from './echart/byteAxis'

/** CPU 时间与磁盘读写从进程启动起累计 */
interface ProcessUsage {
  pid: number
  name: string
  command: string
  username: string
  start_time: string
  threads: number
  cpu_time: number
  memory: number
  disk_read: number
  disk_write: number
}

interface Usage {
  time: string
  memory: number
  processes: ProcessUsage[]
}

interface Point {
  time: number
  memory: number
  /** 与上次采样比较得出，首个采样没有 */
  cpu?: number
  read?: number
  write?: number
}

interface History {
  points: Point[]
  processes: (ProcessUsage & { cpu?: number })[]
}

const historyMs = 5 * 60 * 1000
/** 横轴的最短跨度，数据更多后随之拉长 */
const minSpanMs = 60 * 1000

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)

function append(history: History | undefined, usage: Usage): History {
  const time = Date.parse(usage.time)
  const last = history?.points.at(-1)
  if (!last) return { points: [{ time, memory: usage.memory }], processes: usage.processes }

  const previous = new Map(history!.processes.map((process) => [process.pid, process]))
  // 上次没有的进程是新启动的，从零算起
  const rateOf = (process: ProcessUsage, key: 'cpu_time' | 'disk_read' | 'disk_write') =>
    (Math.max(0, process[key] - (previous.get(process.pid)?.[key] ?? 0)) * 1000) /
    (time - last.time)
  const processes = usage.processes.map((process) => ({
    ...process,
    cpu: rateOf(process, 'cpu_time') * 100,
  }))
  const point = {
    time,
    memory: usage.memory,
    cpu: sum(processes.map(({ cpu }) => cpu)),
    read: sum(processes.map((process) => rateOf(process, 'disk_read'))),
    write: sum(processes.map((process) => rateOf(process, 'disk_write'))),
  }
  return {
    points: [...history!.points, point].filter((item) => item.time >= time - historyMs),
    processes,
  }
}

const formatCpu = (value: number) => `${value.toFixed(2)}%`

interface ServiceUsageProps {
  service: string
  /** 一页有多个服务时用来区分 */
  title?: string
  /** 页面已有更详细的进程列表时不显示 */
  hideProcesses?: boolean
}

/** 服务的资源占用曲线与进程，未运行时不显示 */
export default function ServiceUsage({ service, title, hideProcesses }: ServiceUsageProps) {
  const { data: running } = useServiceRunning(service)
  const { data, error, refetch } = useQuery({
    queryKey: ['systemctl', 'usage', service],
    queryFn: async ({ queryKey }) => {
      const usage: Usage = await muteAlert(() => systemctl.usage(service))
      return append(queryClient.getQueryData<History>(queryKey), usage)
    },
    enabled: !!running,
    refetchInterval: ({ state }) => {
      // 首次就失败时等用户重试
      if (!state.data && state.error) return false
      // 第二次采样后才有速率，尽快取到
      return (state.data?.points.length ?? 0) > 1 ? 3000 : 1000
    },
    // 切换标签再回来时曲线仍在，间隔过短的采样算不准速率
    gcTime: historyMs,
    staleTime: 1000,
  })
  if (!running) return null

  const renderBody = () => {
    if (!data) return <LoadState error={error} onRetry={refetch} />
    return (
      <Flex vertical gap="large">
        <Charts points={data.points} />
        {!hideProcesses && <Processes processes={data.processes} />}
      </Flex>
    )
  }

  const heading = $gettext('Real-time Monitoring')
  return <Card title={title ? `${heading} - ${title}` : heading}>{renderBody()}</Card>
}

type Metric = Exclude<keyof Point, 'time'>

function Charts({ points }: { points: Point[] }) {
  const last = points.at(-1)!
  const span = Math.max(minSpanMs, last.time - points[0]!.time)
  const bytes = (format: (value: number) => string) => ({
    format,
    axisOf: (peak: number) => byteAxis(peak, 3, format),
  })
  const charts: {
    key: Metric
    label: string
    format: (value: number) => string
    axisOf: (peak: number) => object
  }[] = [
    {
      key: 'cpu',
      label: $gettext('CPU Usage'),
      format: formatCpu,
      axisOf: (peak) => ({
        type: 'value',
        min: 0,
        max: peak < 4 ? 4 : undefined,
        splitNumber: 3,
        axisLabel: { formatter: '{value}%' },
      }),
    },
    { key: 'memory', label: $gettext('Memory'), ...bytes(formatBytes) },
    { key: 'read', label: $gettext('Disk Read'), ...bytes(formatSpeed) },
    { key: 'write', label: $gettext('Disk Write'), ...bytes(formatSpeed) },
  ]

  const optionOf = ({
    key,
    label,
    format,
    axisOf,
  }: (typeof charts)[number]): EChartsCoreOption => ({
    // 横轴随时间平移，动画会让曲线抖动
    animation: false,
    tooltip: {
      trigger: 'axis',
      valueFormatter: (value: number | undefined) => (value === undefined ? '-' : format(value)),
    },
    grid: { top: 8 },
    xAxis: {
      type: 'time',
      min: last.time - span,
      max: last.time,
      splitNumber: 3,
      axisLabel: { hideOverlap: true, formatter: '{HH}:{mm}:{ss}' },
    },
    yAxis: axisOf(Math.max(0, ...points.map((point) => point[key] ?? 0))),
    series: [
      {
        name: label,
        type: 'line',
        data: points.map((point) => [point.time, point[key]]),
        areaStyle: { opacity: 0.15 },
      },
    ],
  })

  return (
    <div className="@container">
      <div className="grid gap-x-6 gap-y-4 @xl:grid-cols-2 @5xl:grid-cols-4">
        {charts.map((chart) => {
          const value = last[chart.key]
          return (
            <div key={chart.key} className="min-w-0">
              <Statistic
                title={chart.label}
                value={value === undefined ? '-' : chart.format(value)}
              />
              <EChart className="mt-2 h-40 @7xl:h-56" option={optionOf(chart)} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Processes({ processes }: Pick<History, 'processes'>) {
  return (
    <DataTable
      rowKey="pid"
      size="small"
      striped
      scroll={{ y: '50vh' }}
      columns={[
        { title: $gettext('Process'), key: 'name', dataIndex: 'name', width: 150, ellipsis: true },
        { title: 'PID', key: 'pid', dataIndex: 'pid', width: 90, align: 'end' },
        {
          title: $gettext('Command'),
          key: 'command',
          dataIndex: 'command',
          minWidth: 240,
          ellipsis: true,
        },
        {
          title: $gettext('User'),
          key: 'username',
          dataIndex: 'username',
          width: 110,
          ellipsis: true,
        },
        {
          title: 'CPU',
          key: 'cpu',
          width: 90,
          align: 'end',
          sorter: (a, b) => (a.cpu ?? 0) - (b.cpu ?? 0),
          render: (_, { cpu }) => (cpu === undefined ? '-' : formatCpu(cpu)),
        },
        {
          title: $gettext('Memory'),
          key: 'memory',
          width: 110,
          align: 'end',
          sorter: (a, b) => a.memory - b.memory,
          render: (_, { memory }) => formatBytes(memory),
        },
        {
          title: $gettext('Threads'),
          key: 'threads',
          dataIndex: 'threads',
          width: 90,
          align: 'end',
        },
        {
          title: $gettext('Start Time'),
          key: 'start_time',
          width: 164,
          className: 'tabular-nums',
          render: (_, { start_time }) => formatDateTime(start_time),
        },
      ]}
      dataSource={processes}
    />
  )
}
