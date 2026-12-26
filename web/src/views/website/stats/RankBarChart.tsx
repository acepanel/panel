import { BarChart } from 'echarts/charts'
import { use as register, type EChartsCoreOption } from 'echarts/core'

import { usePx } from '@/design/scale'
import { $gettext } from '@/utils/gettext'

import ChartCard from './ChartCard'

register(BarChart)

interface RankItem {
  name: string
  requests: number
  /** 提示框里附加的一行 */
  extra?: string
}

interface RankBarChartProps {
  title: string
  items: RankItem[]
}

/** 请求数横向排行图 */
export default function RankBarChart({ title, items }: RankBarChartProps) {
  const px = usePx()
  const labels = items.map(({ requests }) => requests.toLocaleString())

  const option: EChartsCoreOption = {
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: ([{ dataIndex }]: any) => {
        const { name, extra } = items[dataIndex]!
        const lines = [name, `${$gettext('Requests')}: ${labels[dataIndex]}`, extra]
        return lines.filter(Boolean).join('<br/>')
      },
    },
    grid: {
      left: 0,
      // 给最长的数值留出位置
      right: px(12 + 7 * Math.max(...labels.map((label) => label.length))),
      top: 0,
      bottom: 0,
      outerBoundsMode: 'same',
    },
    xAxis: { type: 'value', show: false },
    yAxis: {
      type: 'category',
      inverse: true,
      data: items.map((item) => item.name),
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { width: px(100), overflow: 'truncate', interval: 0 },
    },
    series: [
      {
        type: 'bar',
        data: items.map((item) => item.requests),
        barWidth: '50%',
        barMaxWidth: px(20),
        itemStyle: { borderRadius: [0, 3, 3, 0] },
        label: {
          show: true,
          position: 'right',
          formatter: ({ dataIndex }: any) => labels[dataIndex],
        },
      },
    ],
  }

  return <ChartCard title={title} minHeight={`${items.length * 1.5}rem`} option={option} />
}
