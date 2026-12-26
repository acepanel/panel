import { lazy, Suspense } from 'react'

import type { EChartProps } from './echart/Chart'

const Chart = lazy(() => import('./echart/Chart'))

/** 折线图可直接使用，其它图表类型由使用处通过 use() 注册 */
export default function EChart(props: EChartProps) {
  return (
    <Suspense fallback={<div className={props.className} />}>
      <Chart {...props} />
    </Suspense>
  )
}
