import { Card, Spin, theme } from 'antd'
import { useContext, useState } from 'react'

import website from '@/api/panel/website'
import MetricTile from '@/components/common/MetricTile'
import Popselect from '@/components/common/Popselect'
import LoadState from '@/components/system/LoadState'
import { $gettext } from '@/utils/gettext'

import { StatContext } from './statContext'
import { errorCodes } from './statusCodes'
import { elapsedOf } from './trend'
import TrendChart from './TrendChart'
import { useStatQuery } from './useStatQuery'

const percent = (value: number, total: number) =>
  total > 0 ? `${((value / total) * 100).toFixed(1)}%` : '0%'

const groups = [
  { name: '2xx', key: 'status_2xx' },
  { name: '3xx', key: 'status_3xx' },
  { name: '4xx', key: 'status_4xx', errors: errorCodes['4xx'] },
  { name: '5xx', key: 'status_5xx', errors: errorCodes['5xx'] },
]

const totalOf = (counts: any) => groups.reduce((sum, { key }) => sum + counts[key], 0)

export default function StatusCodesTab() {
  const { token } = theme.useToken()
  const { isToday, openErrors } = useContext(StatContext)
  // 2xx 占绝大多数，缺省隐藏才看得清其余的变化
  const [selected, setSelected] = useState<Record<string, boolean>>({ '2xx': false })
  const { loading, data, error, refresh } = useStatQuery({
    queryKey: ['statOverview'],
    queryFn: ({ start, end, sites }) => website.statOverview(start, end, sites),
  })
  if (error || !data) return <LoadState error={error} onRetry={refresh} />

  const series: any[] = data.series ?? []
  const points = isToday ? elapsedOf(series) : series
  const total = totalOf(data.current)

  return (
    <Spin spinning={loading} delay={300}>
      <Card>
        <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
          {groups.map(({ name, key, errors }) => {
            const value = data.current[key]
            const tile = (
              <MetricTile
                key={name}
                label={name}
                value={value.toLocaleString()}
                note={percent(value, total)}
                extra={errors && <span className="text-brand">{$gettext('View')}</span>}
              />
            )
            if (!errors) return tile
            return (
              <Popselect
                key={name}
                trigger={['click']}
                options={errors.map((code) => ({ label: String(code), value: code }))}
                onChange={(status) => openErrors({ status })}
              >
                {tile}
              </Popselect>
            )
          })}
        </div>
        <TrendChart
          className="h-[50vh] min-h-80"
          keys={series.map(({ key }) => key)}
          legend={{ selected }}
          onEvents={{ legendselectchanged: ({ selected }) => setSelected(selected) }}
          formatValue={({ value, dataIndex }) =>
            `${value.toLocaleString()} (${percent(value, totalOf(points[dataIndex]))})`
          }
          series={groups.map(({ name, key }) => ({
            name,
            data: points.map((point) => point[key]),
            stack: 'status',
            areaStyle: { opacity: 0.6 },
            lineStyle: { width: 1 },
            // 默认色板没有红色
            ...(name === '5xx' && { itemStyle: { color: token.colorError } }),
          }))}
        />
      </Card>
    </Spin>
  )
}
