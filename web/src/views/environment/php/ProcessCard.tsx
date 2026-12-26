import { useQuery } from '@tanstack/react-query'
import { Badge, Card } from 'antd'

import php from '@/api/panel/environment/php'
import DataTable from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

export default function ProcessCard({ slug }: { slug: number }) {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['php', 'load', 'processes', slug],
    queryFn: () => muteAlert(() => php.processes(slug)),
  })

  return (
    <Card
      title={$gettext('FPM Processes')}
      extra={<RefreshButton loading={isFetching} onClick={() => refetch()} />}
    >
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <DataTable<any>
          rowKey="pid"
          size="small"
          striped
          scroll={{ y: '50vh' }}
          loading={isFetching}
          columns={[
            { title: 'PID', key: 'pid', dataIndex: 'pid', width: 80 },
            {
              title: $gettext('State'),
              key: 'state',
              dataIndex: 'state',
              width: 130,
              ellipsis: true,
              render: (state) => (
                <Badge status={state === 'Idle' ? 'default' : 'success'} text={state} />
              ),
            },
            {
              title: $gettext('Requests'),
              key: 'requests',
              dataIndex: 'requests',
              width: 110,
              align: 'end',
              sorter: (a, b) => a.requests - b.requests,
            },
            { title: $gettext('Method'), key: 'method', dataIndex: 'method', width: 80 },
            { title: 'URI', key: 'uri', dataIndex: 'uri', minWidth: 140, ellipsis: true },
            {
              title: $gettext('Duration (ms)'),
              key: 'request_duration',
              dataIndex: 'request_duration',
              width: 150,
              align: 'end',
              sorter: (a, b) => a.request_duration - b.request_duration,
              render: (duration) => Math.round(duration / 1000),
            },
            {
              title: $gettext('Memory'),
              key: 'last_request_memory',
              dataIndex: 'last_request_memory',
              width: 110,
              align: 'end',
              sorter: (a, b) => a.last_request_memory - b.last_request_memory,
              render: (memory) => formatBytes(memory),
            },
            {
              title: $gettext('Script'),
              key: 'script',
              dataIndex: 'script',
              minWidth: 140,
              ellipsis: true,
            },
          ]}
          dataSource={data ?? []}
        />
      )}
    </Card>
  )
}
