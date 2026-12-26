import website from '@/api/panel/website'
import type { DataTableColumn } from '@/components/system/DataTable'
import { $gettext } from '@/utils/gettext'

import { numberColumn } from './numberColumn'
import RankBarChart from './RankBarChart'
import RankView from './RankView'
import { useStatQuery } from './useStatQuery'

export default function ClientsTab() {
  const { loading, data, items, error, refresh } = useStatQuery({
    queryKey: ['statClients'],
    queryFn: ({ start, end, sites }) => website.statClients(start, end, sites),
  })

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Browser'),
      key: 'browser',
      dataIndex: 'browser',
      minWidth: 100,
      ellipsis: true,
    },
    { title: $gettext('OS'), key: 'os', dataIndex: 'os', minWidth: 100, ellipsis: true },
    numberColumn({ title: $gettext('Requests'), key: 'requests', width: 110 }),
  ]

  return (
    <RankView
      rowKey={(row) => `${row.browser}|${row.os}`}
      error={error}
      onRetry={refresh}
      loading={loading}
      columns={columns}
      dataSource={items}
      loaded={!!data}
      charts={
        items.length > 0 && (
          <>
            <RankBarChart title={$gettext('Browsers')} items={data!.browsers.slice(0, 10)} />
            <RankBarChart title={$gettext('OS')} items={data!.os.slice(0, 15)} />
          </>
        )
      }
    />
  )
}
