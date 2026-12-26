import website from '@/api/panel/website'
import type { DataTableColumn } from '@/components/system/DataTable'
import { $gettext } from '@/utils/gettext'

import { numberColumn } from './numberColumn'
import RankBarChart from './RankBarChart'
import RankView from './RankView'
import { useStatQuery } from './useStatQuery'

const formatShare = (percent: number) => `${percent.toFixed(1)}%`

export default function SpidersTab() {
  const { loading, data, items, error, refresh } = useStatQuery({
    queryKey: ['statSpiders'],
    queryFn: ({ start, end, sites }) => website.statSpiders(start, end, sites),
  })

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Spider'),
      key: 'spider',
      dataIndex: 'spider',
      minWidth: 100,
      ellipsis: true,
    },
    numberColumn({ title: $gettext('Requests'), key: 'requests', width: 110 }),
    numberColumn({
      title: $gettext('Percentage'),
      key: 'percent',
      width: 110,
      format: formatShare,
      sortable: false,
    }),
  ]

  return (
    <RankView
      rowKey="spider"
      error={error}
      onRetry={refresh}
      loading={loading}
      columns={columns}
      dataSource={items}
      loaded={!!data}
      charts={
        items.length > 0 && (
          <RankBarChart
            title={$gettext('Requests')}
            items={items.slice(0, 20).map(({ spider, requests, percent }) => ({
              name: spider,
              requests,
              extra: `${$gettext('Percentage')}: ${formatShare(percent)}`,
            }))}
          />
        )
      }
    />
  )
}
