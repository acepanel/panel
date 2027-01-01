import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Button, Select } from 'antd'
import { useState } from 'react'

import log from '@/api/panel/log'
import RefreshButton from '@/components/system/RefreshButton'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { formatDateTime } from '@/utils/common'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { toOptions } from '@/utils/options'
import { queryClient } from '@/utils/query'

import CleanPopover from './CleanPopover'
import type { LogEntry } from './columns'
import FillTable, { type LogColumns } from './FillTable'
import FilterSelect from './FilterSelect'
import LimitSelect from './LimitSelect'

interface LogTableProps extends LogColumns<LogEntry> {
  type: 'app' | 'db' | 'http'
  /** 传入时可按条目的 type 过滤 */
  types?: Record<string, string>
}

export default function LogTable({ type, types, ...table }: LogTableProps) {
  // date 为空表示今天
  const [filters, setFilters] = useState({ limit: 200, date: '', level: '', keyword: '' })
  const { limit, date, level, keyword } = filters
  const [entryType, setEntryType] = useState('')

  const { data: dates } = useQuery<string[]>({
    queryKey: ['log', 'dates', type],
    queryFn: () => log.dates(type),
  })
  const { data, error, isFetching, refetch } = useQuery<LogEntry[]>({
    queryKey: ['log', 'list', type, limit, date, level, keyword],
    queryFn: () => muteAlert(() => log.list(type, limit, date, level, keyword)),
    placeholderData: keepPreviousData,
  })
  // 接口不能按类型查询
  const rows = entryType ? data?.filter((row) => row.type === entryType) : data

  const updateFilters = (patch: Partial<typeof filters>) =>
    setFilters((prev) => ({ ...prev, ...patch }))

  // 选中的日期可能已被清理，回到今天
  const handleCleaned = () => {
    updateFilters({ date: '' })
    void queryClient.invalidateQueries({ queryKey: ['log', 'dates', type] })
    void queryClient.invalidateQueries({
      queryKey: ['log', 'list', type, limit, '', level, keyword],
    })
  }

  return (
    <>
      <TableToolbar
        extra={
          <>
            {types && (
              <FilterSelect
                label={$gettext('Type')}
                options={Object.entries(types).map(([value, label]) => ({ label, value }))}
                value={entryType}
                onChange={setEntryType}
              />
            )}
            <FilterSelect
              className="md:w-32"
              label={$gettext('Level')}
              options={toOptions(['DEBUG', 'INFO', 'WARN', 'ERROR'])}
              value={level}
              onChange={(level) => updateFilters({ level })}
            />
            <Select
              className="md:w-32"
              aria-label={$gettext('Date')}
              options={[{ label: $gettext('Today'), value: '' }, ...toOptions(dates ?? [])]}
              value={date}
              onChange={(date) => updateFilters({ date })}
            />
            <LimitSelect
              value={limit}
              onChange={(limit) => updateFilters({ limit })}
              matched={entryType && `${rows?.length ?? 0} / ${data?.length ?? 0}`}
            />
            <SearchInput onSearch={(keyword) => updateFilters({ keyword })} />
            <RefreshButton loading={isFetching} onClick={() => refetch()} />
          </>
        }
      >
        <Button href={log.exportUrl(type, entryType, date, level, keyword)} target="_blank">
          {$gettext('Export')}
        </Button>
        <CleanPopover type={type} onCleaned={handleCleaned} />
      </TableToolbar>
      <FillTable
        {...table}
        data={rows?.map((row) => ({ ...row, time: formatDateTime(row.time) }))}
        loading={isFetching}
        error={error}
        onRetry={refetch}
      />
    </>
  )
}
