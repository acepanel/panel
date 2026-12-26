import clsx from 'clsx'
import type { ReactNode } from 'react'

import StatTable, { type StatTableProps } from './StatTable'

interface RankViewProps extends StatTableProps {
  /** 首次加载完成 */
  loaded: boolean
  /** 没有数据时传 false，表格占满整行 */
  charts: ReactNode
  /** 列多时表格占三分之二，缺省占三分之一 */
  wide?: boolean
}

/** 左侧排行表、右侧图，两侧等高；放不下时上下排列，表在前 */
export default function RankView({ loaded, charts, wide, pagination, ...table }: RankViewProps) {
  const alone = (loaded || table.error) && !charts

  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <div className={clsx('min-w-0', alone ? 'xl:col-span-3' : wide && 'xl:col-span-2')}>
        <StatTable
          virtual
          scroll={{ y: '60vh' }}
          // 去掉缺省的下边距，与右侧底边对齐
          pagination={pagination && { ...pagination, className: 'mb-0' }}
          {...table}
        />
      </div>
      {charts && (
        <div
          className={clsx('grid gap-4 md:auto-cols-fr md:grid-flow-col', !wide && 'xl:col-span-2')}
        >
          {charts}
        </div>
      )}
    </div>
  )
}
