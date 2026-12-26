import { Tag } from 'antd'

import type { DataTableColumn } from '@/components/system/DataTable'
import { $gettext } from '@/utils/gettext'

import { formatLatency, timeColumn, type LogEntry } from './columns'
import LogTable from './LogTable'

const statusColor = (code: number) => {
  if (code >= 500) return 'red'
  if (code >= 400) return 'orange'
  return code >= 200 && code < 300 ? 'green' : undefined
}

/** 去掉端口，IPv6 带端口时形如 [::1]:54321 */
const stripPort = (ip: string) =>
  (ip.match(/^\[(.+)\]:\d+$/) ?? ip.match(/^([^:]+):\d+$/))?.[1] ?? ip

const methodOf = ({ extra }: LogEntry): string => extra?.['http.request.method'] || '-'
const pathOf = ({ extra }: LogEntry): string => extra?.['url.path'] || '-'
const latencyOf = ({ extra }: LogEntry) => formatLatency(extra?.['event.duration'])
const statusOf = ({ extra }: LogEntry) => {
  const status = extra?.['http.response.status_code']
  return status ? <Tag color={statusColor(status)}>{status}</Tag> : '-'
}
const clientOf = ({ extra }: LogEntry) => {
  const ip = extra?.['client.ip']
  return ip ? stripPort(ip) : '-'
}

export default function HttpLog() {
  const columns: DataTableColumn<LogEntry>[] = [
    timeColumn(),
    { title: $gettext('Method'), key: 'method', width: 90, render: (_, row) => methodOf(row) },
    {
      title: $gettext('Path'),
      key: 'path',
      minWidth: 240,
      ellipsis: true,
      render: (_, row) => pathOf(row),
    },
    { title: $gettext('Status'), key: 'status', width: 90, render: (_, row) => statusOf(row) },
    {
      title: $gettext('Client IP'),
      key: 'client_ip',
      width: 170,
      ellipsis: true,
      render: (_, row) => clientOf(row),
    },
    {
      title: $gettext('Duration'),
      key: 'duration',
      width: 120,
      align: 'end',
      render: (_, row) => latencyOf(row),
    },
  ]

  return (
    <LogTable
      type="http"
      columns={columns}
      compact={(row) => ({
        status: (
          <>
            {statusOf(row)}
            <span className="ms-auto shrink-0 tabular-nums">{latencyOf(row)}</span>
          </>
        ),
        content: (
          <div className="break-all">
            {`${methodOf(row)} ${pathOf(row)}`}
            <span className="ms-3 text-text-secondary">{clientOf(row)}</span>
          </div>
        ),
      })}
    />
  )
}
