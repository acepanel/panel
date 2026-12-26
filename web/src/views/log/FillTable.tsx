import { Flex } from 'antd'
import type { ReactNode } from 'react'

import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import { useResponsive } from '@/hooks/useResponsive'

export interface LogColumns<Row> {
  columns: DataTableColumn<Row>[]
  /** 手机上每条两行，第一行为时间和状态，第二行为内容 */
  compact: (row: Row) => { status: ReactNode; content: ReactNode }
}

interface FillTableProps extends LogColumns<any> {
  data?: any[]
  loading: boolean
  error: Error | null
  onRetry: () => unknown
}

/** 占满剩余高度的日志表格 */
export default function FillTable({
  columns,
  compact,
  data,
  loading,
  error,
  onRetry,
}: FillTableProps) {
  const { isMobile } = useResponsive()

  const compactColumns: DataTableColumn<any>[] = [
    {
      key: 'entry',
      minWidth: 240,
      render: (_, row) => {
        const { status, content } = compact(row)
        return (
          <Flex vertical className="gap-1">
            <Flex align="center" gap="small" className="text-xs text-text-secondary">
              <span className="shrink-0 tabular-nums">{row.time}</span>
              {status}
            </Flex>
            {content}
          </Flex>
        )
      },
    },
  ]

  if (error) return <LoadError error={error} onRetry={onRetry} />

  return (
    <div className="flex min-h-75 flex-1 flex-col">
      <DataTable
        rowKey="_id"
        size="small"
        striped
        virtual
        fill
        showHeader={!isMobile}
        loading={loading}
        columns={isMobile ? compactColumns : columns}
        // 日志没有唯一标识，带上时间，刷新后展开的行不会错位
        dataSource={data?.map((row, index) => ({ ...row, _id: `${row.time}-${index}` }))}
      />
    </div>
  )
}
