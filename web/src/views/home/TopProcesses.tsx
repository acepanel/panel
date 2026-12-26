import { useQuery } from '@tanstack/react-query'
import { Flex, Skeleton, Typography } from 'antd'

import home from '@/api/panel/home'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import type { ProcessStat } from './types'

interface Props {
  type: 'cpu' | 'memory'
}

export default function TopProcesses({ type }: Props) {
  const { data, error, refetch } = useQuery<ProcessStat[]>({
    queryKey: ['home', 'topProcesses', type],
    queryFn: () => home.topProcesses(type),
    // 短时间内再次打开先显示上次的结果
    gcTime: 60 * 1000,
  })

  const meta = {
    cpu: {
      title: $gettext('CPU Top5 Processes'),
      column: 'CPU',
      format: (value: number) => `${value.toFixed(1)}%`,
    },
    memory: {
      title: $gettext('Memory Top5 Processes'),
      column: $gettext('Memory'),
      format: formatBytes,
    },
  }[type]

  const columns: DataTableColumn<ProcessStat>[] = [
    { title: 'PID', key: 'pid', dataIndex: 'pid', width: 80 },
    { title: $gettext('Name'), key: 'name', dataIndex: 'name', width: 120, ellipsis: true },
    {
      title: meta.column,
      key: 'value',
      dataIndex: 'value',
      width: 100,
      align: 'end',
      render: meta.format,
    },
    { title: $gettext('User'), key: 'username', dataIndex: 'username', width: 90, ellipsis: true },
    {
      title: $gettext('Command'),
      key: 'command',
      dataIndex: 'command',
      minWidth: 160,
      ellipsis: true,
    },
  ]

  const renderBody = () => {
    if (data) return <DataTable size="small" rowKey="pid" columns={columns} dataSource={data} />
    if (error) return <LoadError error={error} onRetry={refetch} />
    return <Skeleton active title={false} paragraph={{ rows: 5 }} />
  }

  return (
    <Flex vertical gap="small">
      <Typography.Text strong>{meta.title}</Typography.Text>
      {renderBody()}
    </Flex>
  )
}
