import { Card } from 'antd'

import website from '@/api/panel/website'
import type { DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import { countryName } from '@/utils/country'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import { numberColumn } from './numberColumn'
import RankBarChart from './RankBarChart'
import RankView from './RankView'
import { useStatQuery } from './useStatQuery'

const formatGeo = (row: any) =>
  [countryName(row.country), row.region, row.city].filter(Boolean).join(' ') || '-'

export default function IPsTab() {
  const { loading, items, error, refresh, pagination, sortable } = useStatQuery({
    queryKey: ['statIPs'],
    queryFn: ({ start, end, sites, page, limit }) =>
      website.statIPs(start, end, sites, page, limit),
  })
  // 按 isp 分组时 ISP 名称在 country 字段
  const isp = useStatQuery({
    queryKey: ['statGeos', 'isp', 15],
    queryFn: ({ start, end, sites }) => website.statGeos(start, end, sites, 'isp', undefined, 15),
  })
  const isps = isp.items.filter((item) => item.country)

  const renderChart = () => {
    const title = $gettext('ISP Distribution')
    if (isp.error) {
      return (
        <Card title={title}>
          <LoadError error={isp.error} onRetry={isp.refresh} />
        </Card>
      )
    }
    return (
      isps.length > 0 && (
        <RankBarChart
          title={title}
          items={isps.map(({ country, requests, bandwidth }) => ({
            name: country,
            requests,
            extra: `${$gettext('Bandwidth')}: ${formatBytes(bandwidth)}`,
          }))}
        />
      )
    )
  }

  const columns: DataTableColumn<any>[] = [
    { title: 'IP', key: 'ip', dataIndex: 'ip', minWidth: 140, ellipsis: true },
    {
      title: $gettext('Location'),
      key: 'country',
      minWidth: 160,
      ellipsis: true,
      render: (_, row) => formatGeo(row),
    },
    {
      title: 'ISP',
      key: 'isp',
      dataIndex: 'isp',
      minWidth: 120,
      ellipsis: true,
      render: (isp) => isp || '-',
    },
    numberColumn({ title: $gettext('Requests'), key: 'requests', width: 110, sortable }),
    numberColumn({
      title: $gettext('Bandwidth'),
      key: 'bandwidth',
      width: 120,
      format: formatBytes,
      sortable,
    }),
  ]

  return (
    <RankView
      wide
      rowKey="ip"
      error={error}
      onRetry={refresh}
      loading={loading}
      columns={columns}
      dataSource={items}
      pagination={pagination}
      loaded={!!isp.data}
      charts={renderChart()}
    />
  )
}
