import { useContext } from 'react'

import website from '@/api/panel/website'
import type { DataTableColumn } from '@/components/system/DataTable'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import { numberColumn } from './numberColumn'
import { StatContext } from './statContext'
import StatTable from './StatTable'
import { useStatQuery } from './useStatQuery'

export default function SitesTab() {
  const { openErrors } = useContext(StatContext)
  const { loading, items, error, refresh } = useStatQuery({
    queryKey: ['statSites'],
    queryFn: ({ start, end, sites }) => website.statSites(start, end, sites),
  })

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Site'),
      key: 'site',
      minWidth: 140,
      ellipsis: true,
      render: (_, { site }) => <a onClick={() => openErrors({ site })}>{site}</a>,
    },
    numberColumn({ title: 'PV', key: 'pv', width: 90 }),
    numberColumn({ title: 'UV', key: 'uv', width: 90 }),
    numberColumn({ title: 'IP', key: 'ip', width: 90 }),
    numberColumn({
      title: $gettext('Outbound'),
      key: 'bandwidth',
      width: 115,
      format: formatBytes,
    }),
    numberColumn({
      title: $gettext('Inbound'),
      key: 'bandwidth_in',
      width: 115,
      format: formatBytes,
    }),
    numberColumn({ title: $gettext('Requests'), key: 'requests', width: 110 }),
    numberColumn({
      title: $gettext('Errors'),
      key: 'errors',
      width: 95,
      format: (errors, { site }) =>
        errors > 0 ? <a onClick={() => openErrors({ site })}>{errors.toLocaleString()}</a> : errors,
    }),
    numberColumn({ title: $gettext('Spiders'), key: 'spiders', width: 95 }),
  ]

  return (
    <StatTable
      rowKey="site"
      error={error}
      onRetry={refresh}
      loading={loading}
      columns={columns}
      dataSource={items}
    />
  )
}
