import { Card } from 'antd'
import type { EChartsCoreOption } from 'echarts/core'

import EChart from '@/components/common/EChart'

interface ChartCardProps {
  title: string
  /** CSS 长度，左侧的表更高时撑满 */
  minHeight: string
  option: EChartsCoreOption
}

/** 排行表旁边的图 */
export default function ChartCard({ title, minHeight, option }: ChartCardProps) {
  return (
    <Card title={title} className="flex flex-col" classNames={{ body: 'flex flex-1' }}>
      <div className="relative flex-1" style={{ minHeight }}>
        <EChart className="absolute inset-0" option={option} />
      </div>
    </Card>
  )
}
