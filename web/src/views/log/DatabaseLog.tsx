import SqlDetail from '@/components/common/SqlDetail'
import type { DataTableColumn } from '@/components/system/DataTable'
import { $gettext } from '@/utils/gettext'

import { formatLatency, levelColumn, levelTag, timeColumn, type LogEntry } from './columns'
import LogTable from './LogTable'

const queryOf = ({ msg, extra }: LogEntry) => (
  <>
    {extra?.error && <div className="break-all text-error">{extra.error}</div>}
    {extra?.query ? <SqlDetail sql={extra.query} /> : msg || '-'}
  </>
)

export default function DatabaseLog() {
  const columns: DataTableColumn<LogEntry>[] = [
    timeColumn(),
    levelColumn(),
    { title: $gettext('Query'), key: 'query', minWidth: 240, render: (_, row) => queryOf(row) },
    {
      title: $gettext('Duration'),
      key: 'duration',
      width: 120,
      align: 'end',
      render: (_, row) => formatLatency(row.extra?.duration),
    },
    {
      title: $gettext('Rows'),
      key: 'rows',
      width: 90,
      align: 'end',
      render: (_, row) => row.extra?.rows ?? '-',
    },
  ]

  return (
    <LogTable
      type="db"
      columns={columns}
      compact={(row) => ({
        status: (
          <>
            {levelTag(row.level)}
            <span className="ms-auto shrink-0 tabular-nums">
              {formatLatency(row.extra?.duration)}
            </span>
          </>
        ),
        content: <div className="min-w-0">{queryOf(row)}</div>,
      })}
    />
  )
}
