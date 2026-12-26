import { useQuery } from '@tanstack/react-query'
import { Flex, Segmented } from 'antd'

import php from '@/api/panel/environment/php'
import ClearableLog from '@/components/common/ClearableLog'
import LoadState from '@/components/system/LoadState'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

interface LogTabProps {
  slug: number
  service: string
  /** service、error 或 slow，由页面保存，切换标签后不变 */
  source: string
  onSourceChange: (source: string) => void
}

export default function LogTab({ slug, service, source, onSourceChange }: LogTabProps) {
  const errorLog = useQuery({
    queryKey: ['php', 'log', slug],
    queryFn: () => muteAlert(() => php.log(slug)),
  })
  const slowLog = useQuery({
    queryKey: ['php', 'slowLog', slug],
    queryFn: () => muteAlert(() => php.slowLog(slug)),
  })
  const { data: path, error, refetch } = source === 'error' ? errorLog : slowLog

  const sourceSelect = (
    <Segmented
      options={[
        { label: $gettext('Runtime Logs'), value: 'service' },
        { label: $gettext('Error Logs'), value: 'error' },
        { label: $gettext('Slow Logs'), value: 'slow' },
      ]}
      value={source}
      onChange={onSourceChange}
    />
  )

  if (source === 'service') return <ClearableLog service={service}>{sourceSelect}</ClearableLog>
  if (path) return <ClearableLog path={path}>{sourceSelect}</ClearableLog>
  return (
    <Flex vertical gap="medium">
      <Flex>{sourceSelect}</Flex>
      <LoadState error={error} onRetry={refetch} />
    </Flex>
  )
}
