import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Card, Skeleton, Spin } from 'antd'
import dayjs from 'dayjs'

import firewall from '@/api/panel/firewall'
import EChart from '@/components/common/EChart'
import MetricTile from '@/components/common/MetricTile'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import { usePx } from '@/design/scale'
import { formatChange, formatDateTime } from '@/utils/common'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import { formatDate, portColumn, useSourceColumns, type DateRange, type OnFilter } from './shared'

type RankCardProps = DateRange & { onFilter: OnFilter }

export default function OverviewPane({ onFilter, ...dates }: RankCardProps) {
  return (
    <div className="grid gap-4 min-[1440px]:grid-cols-3">
      <Card className="min-[1440px]:col-span-3">
        <SummaryTiles {...dates} />
        {/* 只有一天时没有趋势 */}
        {dates.start !== dates.end && <TrendChart {...dates} />}
      </Card>
      <TopIPsCard {...dates} onFilter={onFilter} />
      <TopPortsCard {...dates} onFilter={onFilter} />
    </div>
  )
}

function SummaryTiles({ start, end }: DateRange) {
  // 对比紧邻的上一个等长时段
  const prevEnd = dayjs(start).subtract(1, 'day')
  const prevStart = prevEnd.subtract(dayjs(end).diff(start, 'day'), 'day')
  const previousDates = [formatDate(prevStart), formatDate(prevEnd)] as const

  const current = useQuery({
    queryKey: ['firewall', 'scanSummary', start, end],
    queryFn: () => muteAlert(() => firewall.scanSummary(start, end)),
    placeholderData: keepPreviousData,
  })
  const previous = useQuery({
    queryKey: ['firewall', 'scanSummary', ...previousDates],
    queryFn: () => muteAlert(() => firewall.scanSummary(...previousDates)),
    placeholderData: keepPreviousData,
  })

  // 今天还没过完，不算变化率
  const isToday = start === formatDate(dayjs())
  const items = [
    { field: 'total_count', title: $gettext('Total Scans') },
    { field: 'unique_ports', title: $gettext('Scanned Ports') },
    { field: 'unique_ips', title: $gettext('Source IPs') },
  ]

  if (current.error) return <LoadError error={current.error} onRetry={current.refetch} />

  const renderNote = (value?: number, previousValue?: number) => {
    if (value === undefined || previousValue === undefined) return '-'
    if (isToday) return `${$gettext('Yesterday')} ${previousValue.toLocaleString()}`
    return (
      <>
        <span className={value > previousValue ? 'text-error' : 'text-text-secondary'}>
          {formatChange(value, previousValue)}
        </span>{' '}
        {$gettext('Previous Period')}
      </>
    )
  }

  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
      {items.map(({ field, title }) => {
        const value = current.data?.[field]
        return (
          <MetricTile
            key={field}
            className="max-md:first:col-span-2"
            label={title}
            value={
              value === undefined ? (
                <Skeleton.Button active size="small" className="align-top" />
              ) : (
                value.toLocaleString()
              )
            }
            note={renderNote(value, previous.data?.[field])}
          />
        )
      })}
    </div>
  )
}

function TrendChart({ start, end }: DateRange) {
  const px = usePx()
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['firewall', 'scanTrend', start, end],
    queryFn: () => muteAlert(() => firewall.scanTrend(start, end)),
    placeholderData: keepPreviousData,
  })
  if (error) {
    return (
      <div className="mt-4">
        <LoadError error={error} onRetry={refetch} />
      </div>
    )
  }

  const days: any[] = data ?? []
  // 有记录的日期不足两天时画不出折线
  if (data !== undefined && days.length < 2) return null

  const scanCount = $gettext('Scan Count')
  const sourceIPs = $gettext('Source IPs')
  const axis = { type: 'value', axisLine: { show: false }, nameGap: px(12) } as const

  return (
    <Spin spinning={isFetching} delay={300}>
      <EChart
        className="mt-4 h-64"
        option={{
          tooltip: { trigger: 'axis' },
          legend: {},
          // 轴名称排在图例下面
          grid: { right: 0, top: px(56), outerBoundsContain: 'axisLabel' },
          xAxis: { type: 'category', data: days.map((day) => day.date) },
          yAxis: [
            { ...axis, name: scanCount, nameTextStyle: { align: 'left' } },
            {
              ...axis,
              name: sourceIPs,
              nameTextStyle: { align: 'right' },
              // 两侧共用一组网格线
              alignTicks: true,
              splitLine: { show: false },
            },
          ],
          series: [
            {
              name: scanCount,
              type: 'line',
              smooth: true,
              data: days.map((day) => day.total_count),
            },
            {
              name: sourceIPs,
              type: 'line',
              smooth: true,
              yAxisIndex: 1,
              data: days.map((day) => day.unique_ips),
            },
          ],
        }}
      />
    </Spin>
  )
}

const countColumn = (): DataTableColumn<any> => ({
  title: $gettext('Scan Count'),
  key: 'total_count',
  dataIndex: 'total_count',
  width: 112,
  align: 'end',
  render: (count) => count.toLocaleString(),
  sorter: (a, b) => a.total_count - b.total_count,
})

function TopIPsCard({ start, end, onFilter }: RankCardProps) {
  const { sourceColumns, blockColumn } = useSourceColumns(onFilter)
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['firewall', 'scanTopIPs', start, end, 10],
    queryFn: () => muteAlert(() => firewall.scanTopIPs(start, end, 10)),
    placeholderData: keepPreviousData,
  })

  const columns: DataTableColumn<any>[] = [
    ...sourceColumns,
    countColumn(),
    {
      title: $gettext('Port Count'),
      key: 'port_count',
      dataIndex: 'port_count',
      width: 96,
      align: 'end',
      className: 'pe-3',
      render: (count) => count.toLocaleString(),
    },
    {
      title: $gettext('Last Seen'),
      key: 'last_seen',
      width: 158,
      render: (_, row) => formatDateTime(row.last_seen),
    },
    blockColumn,
  ]

  return (
    <Card title={$gettext('Top 10 Source IPs')} className="min-[1440px]:col-span-2">
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <DataTable
          rowKey="source_ip"
          striped
          size="small"
          loading={isFetching}
          columns={columns}
          dataSource={data ?? []}
        />
      )}
    </Card>
  )
}

function TopPortsCard({ start, end, onFilter }: RankCardProps) {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['firewall', 'scanTopPorts', start, end, 10],
    queryFn: () => muteAlert(() => firewall.scanTopPorts(start, end, 10)),
    placeholderData: keepPreviousData,
  })

  const columns: DataTableColumn<any>[] = [
    portColumn(onFilter),
    { title: $gettext('Protocol'), key: 'protocol', dataIndex: 'protocol', width: 75 },
    countColumn(),
    {
      title: $gettext('IP Count'),
      key: 'ip_count',
      dataIndex: 'ip_count',
      width: 74,
      align: 'end',
      render: (count) => count.toLocaleString(),
    },
  ]

  return (
    <Card title={$gettext('Top 10 Scanned Ports')}>
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <DataTable
          rowKey={(row) => `${row.protocol}:${row.port}`}
          striped
          size="small"
          loading={isFetching}
          columns={columns}
          dataSource={data ?? []}
        />
      )}
    </Card>
  )
}
