import { useDebounceFn } from 'ahooks'
import { Input, InputNumber } from 'antd'
import { useState } from 'react'

import firewall from '@/api/panel/firewall'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import {
  portColumn,
  useSourceColumns,
  type DateRange,
  type EventFilters,
  type OnFilter,
} from './shared'

interface EventsPaneProps extends DateRange {
  filters: EventFilters
  onFiltersChange: (filters: EventFilters) => void
}

export default function EventsPane({ start, end, filters, onFiltersChange }: EventsPaneProps) {
  const { ip, port, location } = filters
  // 点击表格筛选后重建输入框，显示新的条件
  const [inputKey, setInputKey] = useState(0)

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: ['firewall', 'scanEvents', start, end, ip, port, location],
    queryFn: (page, pageSize) =>
      muteAlert(() =>
        firewall.scanEvents(
          start,
          end,
          page,
          pageSize,
          ip || undefined,
          port || undefined,
          location || undefined,
        ),
      ),
    pageSizes: [20, 50, 100],
  })

  const handleFilter: OnFilter = (patch) => onFiltersChange({ ...filters, ...patch })
  const { run: handlePort } = useDebounceFn(
    (value: number | null) => handleFilter({ port: value }),
    { wait: 300 },
  )
  const { run: handleLocation } = useDebounceFn(
    (value: string) => handleFilter({ location: value.trim() }),
    { wait: 300 },
  )

  const handlePick: OnFilter = (patch) => {
    handleFilter(patch)
    setInputKey((key) => key + 1)
  }
  const { sourceColumns, blockColumn } = useSourceColumns(handlePick)

  const handleClear = async () => {
    await firewall.scanClear()
    void queryClient.invalidateQueries({ queryKey: ['firewall'] })
    message.success($gettext('Cleared successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    ...sourceColumns,
    portColumn(handlePick),
    { title: $gettext('Protocol'), key: 'protocol', dataIndex: 'protocol', width: 85 },
    {
      title: $gettext('Scan Count'),
      key: 'count',
      dataIndex: 'count',
      width: 115,
      align: 'end',
      className: 'pe-6',
      render: (count) => count.toLocaleString(),
    },
    {
      title: $gettext('First Seen'),
      key: 'first_seen',
      width: 162,
      render: (_, row) => formatDateTime(row.first_seen),
    },
    {
      title: $gettext('Last Seen'),
      key: 'last_seen',
      width: 162,
      render: (_, row) => formatDateTime(row.last_seen),
    },
    blockColumn,
  ]

  return (
    <>
      <TableToolbar
        extra={
          <>
            <InputNumber
              key={`port-${inputKey}`}
              className="md:w-28"
              allowClear
              controls={false}
              placeholder={$gettext('Port')}
              defaultValue={port ?? undefined}
              onChange={handlePort}
            />
            <Input
              className="md:w-40"
              allowClear
              placeholder={$gettext('Location')}
              defaultValue={location}
              onChange={(e) => {
                if (!(e.nativeEvent as InputEvent).isComposing) handleLocation(e.target.value)
              }}
              onCompositionEnd={(e) => handleLocation(e.currentTarget.value)}
            />
            <SearchInput
              key={`ip-${inputKey}`}
              placeholder={$gettext('Search IP')}
              defaultValue={ip}
              onSearch={(value) => handleFilter({ ip: value })}
            />
          </>
        }
      >
        <ConfirmDialog
          type="danger"
          content={$gettext('Are you sure you want to clear all scan data?')}
          onConfirm={handleClear}
        >
          <AppButton danger>{$gettext('Clear Data')}</AppButton>
        </ConfirmDialog>
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable
          rowKey="id"
          striped
          size="small"
          loading={loading}
          columns={columns}
          dataSource={items}
          pagination={pagination}
        />
      )}
    </>
  )
}
