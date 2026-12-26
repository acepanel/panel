import { Tag } from 'antd'

import type { DataTableColumn } from '@/components/system/DataTable'
import { $gettext } from '@/utils/gettext'

export interface LogEntry {
  time: string
  level: string
  msg: string
  type?: string
  operator_id?: number
  operator_name?: string
  extra?: Record<string, any>
}

const levelColors: Record<string, string> = { WARN: 'orange', ERROR: 'red' }

export const levelTag = (level: string) => <Tag color={levelColors[level]}>{level}</Tag>

export const timeColumn = (): DataTableColumn<any> => ({
  title: $gettext('Time'),
  key: 'time',
  dataIndex: 'time',
  width: 170,
  className: 'tabular-nums',
})

export const levelColumn = (): DataTableColumn<LogEntry> => ({
  title: $gettext('Level'),
  key: 'level',
  width: 90,
  render: (_, row) => levelTag(row.level),
})

/** duration 单位为纳秒 */
export const formatLatency = (duration: unknown) =>
  duration ? `${(Number(duration) / 1000000).toFixed(2)} ms` : '-'
