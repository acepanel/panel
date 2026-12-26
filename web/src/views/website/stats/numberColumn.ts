import type { ReactNode } from 'react'

import type { DataTableColumn } from '@/components/system/DataTable'

interface NumberColumnOptions {
  key: string
  title: string
  width: number
  /** 缺省取同名字段 */
  value?: (row: any) => number
  format?: (value: number, row: any) => ReactNode
  /** 只排当前已取到的行，数据不止一页时传 false */
  sortable?: boolean
}

/** 数字列，右对齐并加千分位 */
export const numberColumn = ({
  key,
  title,
  width,
  value = (row) => row[key],
  format = (number) => number.toLocaleString(),
  sortable = true,
}: NumberColumnOptions): DataTableColumn<any> => ({
  key,
  title,
  width,
  align: 'end',
  render: (_, row) => format(value(row), row),
  sorter: sortable && ((a, b) => value(a) - value(b)),
})
