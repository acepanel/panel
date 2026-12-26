import { useDebounce } from 'ahooks'
import { InputNumber } from 'antd'
import { useState } from 'react'

import website from '@/api/panel/website'
import type { DataTableColumn } from '@/components/system/DataTable'
import { SubTabsExtra } from '@/components/system/SubTabs'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import { numberColumn } from './numberColumn'
import StatTable from './StatTable'
import { useStatQuery } from './useStatQuery'

export default function SlowURIsTab() {
  const [threshold, setThreshold] = useState<number | null>(100)
  const debounced = useDebounce(threshold, { wait: 300 })

  const { loading, items, error, refresh, pagination, sortable } = useStatQuery({
    queryKey: ['statSlowURIs', debounced],
    queryFn: ({ start, end, sites, page, limit }) =>
      website.statSlowURIs(start, end, sites, debounced || undefined, page, limit),
  })

  const columns: DataTableColumn<any>[] = [
    { title: 'URI', key: 'uri', dataIndex: 'uri', minWidth: 200, ellipsis: true },
    numberColumn({ title: $gettext('Requests'), key: 'requests', width: 120, sortable }),
    numberColumn({
      title: $gettext('Avg Response Time'),
      key: 'avg_time',
      width: 190,
      // 接口只返回有响应时间的 URI
      value: ({ request_time_sum, request_time_count }) => request_time_sum / request_time_count,
      format: (time) => `${time.toLocaleString(undefined, { maximumFractionDigits: 1 })} ms`,
      sortable,
    }),
    numberColumn({
      title: $gettext('Bandwidth'),
      key: 'bandwidth',
      width: 130,
      format: formatBytes,
      sortable,
    }),
    numberColumn({ title: $gettext('Errors'), key: 'errors', width: 120, sortable }),
  ]

  return (
    <>
      <SubTabsExtra>
        <InputNumber
          className="w-40"
          classNames={{ prefix: 'text-text-secondary' }}
          prefix={$gettext('Threshold')}
          suffix="ms"
          min={0}
          step={50}
          value={threshold}
          onChange={setThreshold}
        />
      </SubTabsExtra>
      <StatTable
        rowKey="uri"
        error={error}
        onRetry={refresh}
        loading={loading}
        columns={columns}
        dataSource={items}
        pagination={pagination}
      />
    </>
  )
}
