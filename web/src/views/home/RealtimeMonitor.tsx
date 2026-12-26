import { Card, Flex, Segmented, Select, Statistic, theme } from 'antd'
import type { EChartsCoreOption } from 'echarts/core'
import { useEffect, useReducer, useState } from 'react'

import EChart from '@/components/common/EChart'
import { byteAxis } from '@/components/common/echart/byteAxis'
import { usePx } from '@/design/scale'
import { useResponsive } from '@/hooks/useResponsive'
import { formatDateTime, toTimestamp } from '@/utils/common'
import { formatBytes, formatSpeed } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import { useRealtime, type RealtimeSource } from './hooks/useRealtime'
import type { Realtime } from './types'

const maxPoints = 20

const sumBy = <T,>(rows: T[] | null, pick: (row: T) => number) =>
  (rows ?? []).reduce((sum, row) => sum + pick(row), 0)

const toSample = ({ time, net, disk_io }: Realtime) => ({
  time,
  netSent: sumBy(net, (item) => item.bytesSent),
  netRecv: sumBy(net, (item) => item.bytesRecv),
  diskRead: sumBy(disk_io, (item) => item.readBytes),
  diskWrite: sumBy(disk_io, (item) => item.writeBytes),
  diskTime: sumBy(disk_io, (item) => item.readTime + item.writeTime),
})

/** 累计值，或由两次累计值算出的每秒速率 */
type Sample = ReturnType<typeof toSample>
type Metric = Exclude<keyof Sample, 'time'>

interface History {
  last?: Sample
  points: Sample[]
}

/** 不传采样即清空 */
function reducer(history: History, sample?: Sample): History {
  if (!sample) return { points: [] }
  const { last, points } = history
  // 首个采样只作为基准
  if (!last) return { last: sample, points }
  if (sample.time === last.time) return history

  const rate = (key: Metric) =>
    (sample[key] - last[key]) / (toTimestamp(sample.time) - toTimestamp(last.time))
  const point = {
    time: formatDateTime(sample.time),
    netSent: rate('netSent'),
    netRecv: rate('netRecv'),
    diskRead: rate('diskRead'),
    diskWrite: rate('diskWrite'),
    diskTime: rate('diskTime'),
  }
  return { last: sample, points: [...points, point].slice(-maxPoints) }
}

interface Option {
  label: string
  value: string
}

interface Props {
  source: RealtimeSource
  netOptions?: Option[]
  diskOptions?: Option[]
  onNetsChange: (nets: string[]) => void
  onDisksChange: (disks: string[]) => void
}

export default function RealtimeMonitor({
  source,
  netOptions,
  diskOptions,
  onNetsChange,
  onDisksChange,
}: Props) {
  const { token } = theme.useToken()
  const { isMobile } = useResponsive()
  const px = usePx()
  const [chartType, setChartType] = useState('net')
  const { data } = useRealtime(source)
  const [{ points }, dispatch] = useReducer(reducer, { points: [] })

  useEffect(() => {
    if (data) dispatch(toSample(data))
  }, [data])

  const isNet = chartType === 'net'
  const total = data && toSample(data)
  const current = points.at(-1)

  const metrics = isNet
    ? [
        { label: $gettext('Total Sent'), value: total && formatBytes(total.netSent) },
        { label: $gettext('Total Received'), value: total && formatBytes(total.netRecv) },
        { label: $gettext('Real-time Sent'), value: current && formatSpeed(current.netSent) },
        { label: $gettext('Real-time Received'), value: current && formatSpeed(current.netRecv) },
      ]
    : [
        { label: $gettext('Read'), value: total && formatBytes(total.diskRead) },
        { label: $gettext('Write'), value: total && formatBytes(total.diskWrite) },
        {
          label: $gettext('Real-time Read/Write'),
          value: current && formatSpeed(current.diskRead + current.diskWrite),
        },
        {
          label: $gettext('Read/Write Latency'),
          value: current && `${current.diskTime.toFixed(2)}ms`,
        },
      ]

  const lines: { name: string; key: Metric }[] = isNet
    ? [
        { name: $gettext('Send'), key: 'netSent' },
        { name: $gettext('Receive'), key: 'netRecv' },
      ]
    : [
        { name: $gettext('Read'), key: 'diskRead' },
        { name: $gettext('Write'), key: 'diskWrite' },
      ]
  const peaks = lines.map(({ key }) => Math.max(0, ...points.map((point) => point[key])))
  const peak = Math.max(...peaks)
  const peakLine = lines[peaks.indexOf(peak)]!.key
  const peakIndex = points.findIndex((point) => point[peakLine] === peak)

  const option: EChartsCoreOption = {
    tooltip: { trigger: 'axis', valueFormatter: formatSpeed },
    legend: {},
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: points.map((point) => point.time),
      axisLabel: { hideOverlap: true, formatter: (time: string) => time.slice(11) },
    },
    yAxis: byteAxis(peak, 5, formatSpeed),
    series: lines.map(({ name, key }) => ({
      name,
      type: 'line',
      smooth: true,
      data: points.map((point) => point[key]),
      areaStyle: { opacity: 0.15 },
      markPoint: {
        symbol: 'circle',
        symbolSize: px(8),
        label: {
          position: 'top',
          // 靠近两端时不盖住刻度，也不超出图外
          align: peakIndex < points.length / 2 ? 'left' : 'right',
          color: token.colorText,
          formatter: ({ value }: { value: number }) => formatSpeed(value),
        },
        data: points.length > 1 && peak > 0 && key === peakLine ? [{ type: 'max' }] : [],
      },
    })),
  }

  const deviceSelect = (
    <Select
      className="w-40 max-md:w-full"
      mode="multiple"
      maxTagCount="responsive"
      placeholder={isNet ? $gettext('Network Card') : $gettext('Disk')}
      value={isNet ? source.nets : source.disks}
      options={isNet ? netOptions : diskOptions}
      onChange={(value) => {
        if (isNet) onNetsChange(value)
        else onDisksChange(value)
        dispatch()
      }}
    />
  )

  return (
    <Card
      variant="borderless"
      className="flex flex-col"
      classNames={{ body: 'flex flex-1 flex-col' }}
      title={$gettext('Real-time Monitoring')}
      extra={
        <Flex gap="small">
          {!isMobile && deviceSelect}
          <Segmented
            value={chartType}
            options={[
              { label: $gettext('Network'), value: 'net' },
              { label: $gettext('Disk'), value: 'disk' },
            ]}
            onChange={setChartType}
          />
        </Flex>
      }
    >
      <Flex vertical gap="medium" className="@container flex-1">
        {isMobile && deviceSelect}
        <div className="grid grid-cols-2 gap-4 @lg:grid-cols-4">
          {metrics.map(({ label, value }) => (
            <Statistic key={label} title={label} value={value ?? '-'} />
          ))}
        </div>
        <div className="relative min-h-64 flex-1">
          <EChart className="absolute inset-0" option={option} />
        </div>
      </Flex>
    </Card>
  )
}
