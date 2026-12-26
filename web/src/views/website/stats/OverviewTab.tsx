import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Button, Card, Flex, Spin, theme } from 'antd'
import { useContext, useState } from 'react'

import website from '@/api/panel/website'
import MetricTile from '@/components/common/MetricTile'
import LoadState from '@/components/system/LoadState'
import { formatChange } from '@/utils/common'
import { byteScale, formatBytes, formatSpeed } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import { StatContext, type TimePreset } from './statContext'
import { elapsedOf, isHourly } from './trend'
import TrendChart from './TrendChart'
import { useStatQuery } from './useStatQuery'

type MetricKey = 'pv' | 'uv' | 'ip' | 'bandwidth' | 'requests' | 'errors' | 'spiders'

interface Metric {
  key: MetricKey
  label: string
  isBytes?: boolean
}

interface ChartProps {
  keys: string[]
  /** 不含今天还没到的时段 */
  points: any[]
}

const metricList = (): Metric[] => [
  { key: 'pv', label: 'PV' },
  { key: 'uv', label: 'UV' },
  { key: 'ip', label: 'IP' },
  { key: 'requests', label: $gettext('Requests') },
  { key: 'bandwidth', label: $gettext('Bandwidth'), isBytes: true },
  { key: 'errors', label: $gettext('Errors') },
  { key: 'spiders', label: $gettext('Spiders') },
]

/** 当前与对比时段的名称 */
const periodLabels = (preset: TimePreset, isToday: boolean) => {
  if (isToday) return [$gettext('Today'), $gettext('Yesterday')] as const
  if (preset === 'yesterday') {
    return [$gettext('Yesterday'), $gettext('Day Before Yesterday')] as const
  }
  return [$gettext('Current Period'), $gettext('Previous Period')] as const
}

const formatCount = (value: number) => {
  if (value >= 1000000) return `${(value / 1000000).toFixed(2)}M`
  if (value >= 100000) return `${(value / 1000).toFixed(1)}K`
  return value.toLocaleString()
}

export default function OverviewTab() {
  const { activePreset, isToday, setSiteOptions, openErrors } = useContext(StatContext)
  const [metricKey, setMetricKey] = useState<MetricKey>('pv')
  const { loading, data, error, refresh } = useStatQuery({
    queryKey: ['statOverview'],
    queryFn: async ({ start, end, sites }) => {
      const overview = await website.statOverview(start, end, sites)
      setSiteOptions((overview.sites ?? []).map(({ name }: any) => ({ label: name, value: name })))
      return overview
    },
  })
  if (error || !data) return <LoadState error={error} onRetry={refresh} />

  const metrics = metricList()
  const series: any[] = data.series ?? []
  const keys = series.map(({ key }) => key)
  const points = isToday ? elapsedOf(series) : series
  const labels = periodLabels(activePreset, isToday)

  const renderTile = ({ key, label, isBytes }: Metric) => {
    const format = isBytes ? formatBytes : formatCount
    const current = data.current[key]
    const previous = data.previous[key]
    const comparison = `${labels[1]} ${format(previous)}`
    return (
      <MetricTile
        className="w-full"
        label={label}
        title={isBytes ? undefined : current.toLocaleString()}
        value={format(current)}
        note={
          isToday ? (
            comparison
          ) : (
            <span
              title={comparison}
              className={
                key === 'errors' && current > previous ? 'text-error' : 'text-text-secondary'
              }
            >
              {formatChange(current, previous)}
            </span>
          )
        }
        active={key === metricKey}
        aria-pressed={key === metricKey}
        onClick={() => setMetricKey(key)}
      />
    )
  }

  return (
    <Spin spinning={loading} delay={300}>
      <Flex vertical gap="medium">
        <Card>
          <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4 min-[1400px]:grid-cols-8">
            {metrics.map((metric) => (
              <div key={metric.key} className="relative flex">
                {renderTile(metric)}
                {metric.key === 'errors' && (
                  <Button
                    type="link"
                    size="small"
                    className="absolute end-2 top-2 h-5.5 px-0"
                    onClick={() => openErrors()}
                  >
                    {$gettext('View')}
                  </Button>
                )}
              </div>
            ))}
            <RealtimeTile />
          </div>
          <MetricChart
            keys={keys}
            points={points}
            previousPoints={data.previous_series ?? []}
            metric={metrics.find(({ key }) => key === metricKey)!}
            labels={labels}
          />
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <PerformanceChart keys={keys} points={points} />
          <TrafficChart keys={keys} points={points} />
        </div>
      </Flex>
    </Spin>
  )
}

/** 实时速率，与指标块等宽，不可点击 */
function RealtimeTile() {
  const { data } = useQuery({
    queryKey: ['website', 'statRealtime'],
    queryFn: () => muteAlert(() => website.statRealtime()),
    refetchInterval: 5000,
  })

  return (
    <Flex
      vertical
      justify="space-between"
      className="rounded-md bg-bg-subtle p-2 text-xs whitespace-nowrap text-text-secondary tabular-nums"
    >
      <span title={$gettext('Outbound')}>
        <ArrowUpOutlined /> {data ? formatSpeed(data.bandwidth) : '-'}
      </span>
      <span title={$gettext('Inbound')}>
        <ArrowDownOutlined /> {data ? formatSpeed(data.bandwidth_in) : '-'}
      </span>
      <span>{data ? data.rps.toFixed(1) : '-'} RPS</span>
    </Flex>
  )
}

interface MetricChartProps extends ChartProps {
  previousPoints: any[]
  metric: Metric
  labels: readonly [current: string, previous: string]
}

function MetricChart({
  keys,
  points,
  previousPoints,
  metric: { key, isBytes },
  labels,
}: MetricChartProps) {
  const { token } = theme.useToken()
  const values = points.map((point) => point[key])
  const previousValues = previousPoints.map((point) => point[key])
  const { divisor, unit } = byteScale(isBytes ? Math.max(...values, ...previousValues) : 0)

  return (
    <TrendChart
      className="h-80"
      keys={keys}
      axes={[isBytes ? { format: (value) => `${value} ${unit}` } : {}]}
      formatValue={({ value }) => (isBytes ? formatBytes(value * divisor) : value.toLocaleString())}
      series={[
        { name: labels[0], data: values.map((value) => value / divisor) },
        {
          name: labels[1],
          data: previousValues.map((value) => value / divisor),
          areaStyle: { opacity: 0.05 },
          lineStyle: { width: 1.5, type: 'dashed' },
          itemStyle: { color: token.colorTextTertiary },
        },
      ]}
    />
  )
}

function PerformanceChart({ keys, points }: ChartProps) {
  const seconds = isHourly(keys) ? 3600 : 86400
  const qps = points.map(({ requests }) => Number((requests / seconds).toFixed(2)))
  // 没有请求的时段没有响应时间，不画成 0
  const responseTimes = points.map(({ request_time_sum, request_time_count }) =>
    request_time_count ? Number((request_time_sum / request_time_count).toFixed(1)) : null,
  )
  const lastQps = qps.findLast((value) => value > 0) ?? 0
  const lastResponseTime = responseTimes.findLast((value) => value) ?? 0

  return (
    <Card title={$gettext('Performance')}>
      <TrendChart
        className="h-70"
        keys={keys}
        axes={[{}, { format: (value) => `${value} ms` }]}
        legend={{
          formatter: (name) =>
            name === 'QPS' ? `QPS: ${lastQps}` : `${name}: ${lastResponseTime} ms`,
        }}
        formatValue={({ value, seriesIndex }) => {
          if (value == null) return '-'
          return seriesIndex === 0 ? `${value}` : `${value} ms`
        }}
        series={[
          { name: 'QPS', data: qps },
          {
            name: $gettext('Avg Response Time'),
            data: responseTimes,
            yAxisIndex: 1,
            connectNulls: true,
          },
        ]}
      />
    </Card>
  )
}

function TrafficChart({ keys, points }: ChartProps) {
  const lines = [
    { name: $gettext('Outbound'), values: points.map(({ bandwidth }) => bandwidth) },
    { name: $gettext('Inbound'), values: points.map(({ bandwidth_in }) => bandwidth_in) },
  ]
  const { divisor, unit } = byteScale(Math.max(...lines.flatMap(({ values }) => values)))
  const totalOf = (name: string) =>
    lines.find((line) => line.name === name)!.values.reduce((sum, value) => sum + value, 0)

  return (
    <Card title={$gettext('Traffic')}>
      <TrendChart
        className="h-70"
        keys={keys}
        axes={[{ format: (value) => `${value} ${unit}` }]}
        legend={{ formatter: (name) => `${name}: ${formatBytes(totalOf(name))}` }}
        formatValue={({ value }) => formatBytes(value * divisor)}
        series={lines.map(({ name, values }) => ({
          name,
          data: values.map((value) => value / divisor),
        }))}
      />
    </Card>
  )
}
