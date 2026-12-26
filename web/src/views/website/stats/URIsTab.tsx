import website from '@/api/panel/website'
import type { DataTableColumn } from '@/components/system/DataTable'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import { numberColumn } from './numberColumn'
import StatTable from './StatTable'
import { useStatQuery } from './useStatQuery'

export default function URIsTab() {
  const { loading, items, error, refresh, pagination, sortable } = useStatQuery({
    queryKey: ['statURIs'],
    queryFn: ({ start, end, sites, page, limit }) =>
      website.statURIs(start, end, sites, page, limit),
  })

  const columns: DataTableColumn<any>[] = [
    { title: 'URI', key: 'uri', dataIndex: 'uri', minWidth: 200, ellipsis: true },
    numberColumn({ title: $gettext('Requests'), key: 'requests', width: 120, sortable }),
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
    <StatTable
      rowKey="uri"
      error={error}
      onRetry={refresh}
      loading={loading}
      columns={columns}
      dataSource={items}
      pagination={pagination}
    />
  )
}
