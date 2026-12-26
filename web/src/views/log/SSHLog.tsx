import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Tag } from 'antd'
import { useState } from 'react'

import log from '@/api/panel/log'
import type { DataTableColumn } from '@/components/system/DataTable'
import RefreshButton from '@/components/system/RefreshButton'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import { timeColumn } from './columns'
import FillTable from './FillTable'
import FilterSelect from './FilterSelect'
import LimitSelect from './LimitSelect'

interface SSHLogEntry {
  time: string
  user: string
  ip: string
  port: string
  method: string
  status: string
}

const statusLabels = (): Record<string, string> => ({
  accepted: $gettext('Accepted'),
  failed: $gettext('Failed'),
  invalid_user: $gettext('Invalid User'),
  disconnected: $gettext('Disconnected'),
})

const statusColors: Record<string, string> = {
  accepted: 'green',
  failed: 'red',
  invalid_user: 'red',
}

export default function SSHLog() {
  const [limit, setLimit] = useState(200)
  const [status, setStatus] = useState('')
  const [keyword, setKeyword] = useState('')
  const { data, error, isFetching, refetch } = useQuery<SSHLogEntry[] | null>({
    queryKey: ['log', 'ssh', limit],
    queryFn: () => muteAlert(() => log.ssh(limit)),
    placeholderData: keepPreviousData,
  })

  // 接口按时间正序返回，且只支持条数，其余条件在已取的条目中过滤
  const entries = data?.toReversed() ?? []
  const rows = entries.filter(
    (row) =>
      (!status || row.status === status) &&
      [row.user, row.ip, row.port, row.method].some((text) =>
        text.toLowerCase().includes(keyword.toLowerCase()),
      ),
  )

  const labels = statusLabels()
  const statusTag = (value: string) => (
    <Tag color={statusColors[value]}>{labels[value] ?? value}</Tag>
  )

  const columns: DataTableColumn<SSHLogEntry>[] = [
    timeColumn(),
    {
      title: $gettext('Status'),
      key: 'status',
      width: 140,
      render: (_, row) => statusTag(row.status),
    },
    { title: $gettext('User'), key: 'user', dataIndex: 'user', minWidth: 160 },
    { title: $gettext('Source IP'), key: 'ip', dataIndex: 'ip', minWidth: 160 },
    { title: $gettext('Port'), key: 'port', dataIndex: 'port', width: 90 },
    { title: $gettext('Auth Method'), key: 'method', dataIndex: 'method', width: 190 },
  ]

  return (
    <>
      <TableToolbar
        extra={
          <>
            <FilterSelect
              label={$gettext('Status')}
              options={Object.entries(labels).map(([value, label]) => ({ label, value }))}
              value={status}
              onChange={setStatus}
            />
            <LimitSelect
              value={limit}
              onChange={setLimit}
              matched={status || keyword ? `${rows.length} / ${entries.length}` : ''}
            />
            <SearchInput onSearch={setKeyword} />
            <RefreshButton loading={isFetching} onClick={() => refetch()} />
          </>
        }
      />
      <FillTable
        columns={columns}
        compact={(row: SSHLogEntry) => ({
          status: statusTag(row.status),
          content: [row.user, `${row.ip}:${row.port}`, row.method]
            .filter((text) => text !== '-')
            .join(' · '),
        })}
        data={rows}
        loading={isFetching}
        error={error}
        onRetry={refetch}
      />
    </>
  )
}
