import { useQuery, type QueryKey } from '@tanstack/react-query'
import { Flex, Segmented } from 'antd'

import ClearableLog from '@/components/common/ClearableLog'
import LoadState from '@/components/system/LoadState'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

interface ServiceLogsProps {
  service: string
  /** 日志文件的名称 */
  fileLabel: string
  queryKey: QueryKey
  /** 读取日志文件的路径，须同步发起请求 */
  fetchPath: () => Promise<string>
  /** 缺省直接清空日志文件 */
  clearFile?: () => Promise<unknown>
  /** 显示日志文件，否则为运行日志 */
  isFile: boolean
  onFileChange: (isFile: boolean) => void
}

/** 应用的运行日志与一个日志文件，切换查看 */
export default function ServiceLogs({
  service,
  fileLabel,
  queryKey,
  fetchPath,
  clearFile,
  isFile,
  onFileChange,
}: ServiceLogsProps) {
  const { data, error, refetch } = useQuery({
    queryKey,
    queryFn: () => muteAlert(() => fetchPath()),
  })

  const picker = (
    <Segmented
      options={[
        { label: $gettext('Runtime Logs'), value: false },
        { label: fileLabel, value: true },
      ]}
      value={isFile}
      onChange={onFileChange}
    />
  )

  if (isFile && data === undefined) {
    return (
      <Flex vertical gap="medium">
        <Flex>{picker}</Flex>
        <LoadState error={error} onRetry={refetch} />
      </Flex>
    )
  }
  return (
    <ClearableLog {...(isFile ? { path: data, clear: clearFile } : { service })}>
      {picker}
    </ClearableLog>
  )
}
