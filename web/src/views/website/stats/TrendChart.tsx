import type { EChartsOption, LegendComponentOption, LineSeriesOption } from 'echarts'

import EChart from '@/components/common/EChart'
import type { EChartProps } from '@/components/common/echart/Chart'
import { usePx } from '@/design/scale'

import { isHourly } from './trend'

interface Axis {
  /** 缺省加千分位 */
  format?: (value: number) => string
}

interface TrendChartProps extends Pick<EChartProps, 'onEvents'> {
  /** 须给高度 */
  className: string
  /** 横轴，小时 0-23 或日期 YYYY-MM-DD，今天也包含还没到的时段 */
  keys: string[]
  /** 未给颜色的依次取默认色板 */
  series: LineSeriesOption[]
  /** 纵轴，第二个在右侧 */
  axes?: Axis[]
  legend?: LegendComponentOption
  /** 提示框里每个系列的数值 */
  formatValue: (item: any) => string
}

const formatCount = (value: number) => value.toLocaleString()

/** 统计页的趋势图 */
export default function TrendChart({
  className,
  keys,
  series,
  axes = [{}],
  legend = {},
  formatValue,
  onEvents,
}: TrendChartProps) {
  const px = usePx()
  const hourly = isHourly(keys)

  const option: EChartsOption = {
    tooltip: {
      trigger: 'axis',
      formatter: (items: any) => {
        // 图例全部关闭时没有数据项
        if (items.length === 0) return ''
        const rows = items.map(
          (item: any) => `<div>${item.marker} ${item.seriesName}: ${formatValue(item)}</div>`,
        )
        return `<div class="text-xs"><div class="mb-1 font-semibold">${items[0].name}</div>${rows.join('')}</div>`
      },
    },
    legend,
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: keys.map((key) => (hourly ? `${key.padStart(2, '0')}:00` : key.slice(5))),
      axisLabel: {
        // 按小时时每 3 小时一个刻度，放不下的标签隐藏
        interval: hourly ? (_: number, value: string) => parseInt(value, 10) % 3 === 0 : 'auto',
        hideOverlap: true,
        showMinLabel: true,
      },
    },
    yAxis: axes.map(({ format = formatCount }, i) => ({
      type: 'value',
      axisLabel: { formatter: format },
      // 两侧共用一组网格线
      alignTicks: i > 0,
      splitLine: { show: i === 0, lineStyle: { type: 'dashed' } },
    })),
    series: series.map((line) => ({
      type: 'line',
      smooth: true,
      symbol: 'circle',
      symbolSize: px(6),
      // 只有一个点时连不成线
      showSymbol: line.data!.length === 1,
      areaStyle: { opacity: 0.15 },
      ...line,
    })),
  }

  return <EChart className={className} option={option} onEvents={onEvents} />
}
