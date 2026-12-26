import { useQuery, type QueryKey } from '@tanstack/react-query'
import { Card, Empty, Tag, Typography } from 'antd'
import type { ReactNode } from 'react'

import InfoList from '@/components/system/InfoList'
import LoadState from '@/components/system/LoadState'
import RefreshButton from '@/components/system/RefreshButton'
import { formatDateTime, formatDuration } from '@/utils/common'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

interface LoadItem {
  name: string
  value: string
}

type LoadFormat =
  | 'text'
  | 'copyable'
  | 'duration'
  | 'time'
  | 'timestamp'
  | 'bytes'
  | 'megabytes'
  | 'result'
  | 'health'

interface LoadStatusTableProps {
  queryKey: QueryKey
  /** 须同步发起请求，失败原因显示在卡片内 */
  fetch: () => Promise<LoadItem[] | null>
  /** 以返回顺序或名称指定，缺省给整数加千分位 */
  formats?: Record<string, LoadFormat>
}

const healthColors: Record<string, string> = { green: 'green', yellow: 'orange', red: 'red' }

const formatters: Record<LoadFormat, (value: string) => ReactNode> = {
  text: (value) => value,
  copyable: (value) => <Typography.Text copyable>{value}</Typography.Text>,
  duration: (value) => formatDuration(Number(value)),
  time: (value) => formatDateTime(value),
  timestamp: (value) => formatDateTime(Number(value) * 1000),
  bytes: formatBytes,
  megabytes: (value) => formatBytes(Number(value) * 1024 ** 2),
  result: (value) =>
    value === 'true' ? (
      <Tag color="green">{$gettext('Yes')}</Tag>
    ) : (
      <Tag color="red">{$gettext('No')}</Tag>
    ),
  health: (value) => <Tag color={healthColors[value]}>{value}</Tag>,
}

const toItem = ({ name, value }: LoadItem, format?: LoadFormat): [string, ReactNode] => {
  if (!value) return [name, '-']
  if (!format) return [name, /^\d+$/.test(value) ? Number(value).toLocaleString() : value]
  // 数值已自带单位，去掉名称末尾的“（秒）”
  return [name.replace(/\s*[(（][^()（）]+[)）]$/, ''), formatters[format](value)]
}

/** 服务的负载状态 */
export default function LoadStatusTable({ queryKey, fetch, formats = {} }: LoadStatusTableProps) {
  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () => muteAlert(() => fetch()),
  })

  const renderBody = () => {
    if (error || isPending) return <LoadState error={error} onRetry={refetch} />
    if (!data?.length) return <Empty />
    return (
      <InfoList
        items={data.map((item, index) => toItem(item, formats[index] ?? formats[item.name]))}
      />
    )
  }

  return (
    <Card
      title={$gettext('Load Status')}
      extra={<RefreshButton loading={isFetching} onClick={() => refetch()} />}
    >
      {renderBody()}
    </Card>
  )
}
