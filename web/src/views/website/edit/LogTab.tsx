import { Flex, Segmented } from 'antd'

import ClearableLog from '@/components/common/ClearableLog'

interface LogTabProps {
  /** 已启用的日志，至少一个 */
  logs: { label: string; value: string; path: string }[]
  /** 不在 logs 中时显示第一个 */
  source: string
  onSourceChange: (source: string) => void
}

export default function LogTab({ logs, source, onSourceChange }: LogTabProps) {
  const current = logs.find(({ value }) => value === source) ?? logs[0]!

  return (
    <Flex vertical gap="medium" className="h-full min-h-75">
      {logs.length > 1 && (
        <Segmented
          className="self-start"
          options={logs}
          value={current.value}
          onChange={onSourceChange}
        />
      )}
      <ClearableLog fill path={current.path} />
    </Flex>
  )
}
