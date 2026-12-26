import { Flex } from 'antd'
import { useRef, type ReactNode } from 'react'

import file from '@/api/panel/file'
import systemctl from '@/api/panel/systemctl'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

import RealtimeLog, { type LogHandle } from './RealtimeLog'

interface ClearableLogProps {
  path?: string
  service?: string
  /** 缺省清空 path 文件或 service 的系统日志，应用有自己的清空接口时传入 */
  clear?: () => Promise<unknown>
  /** 日志上方的附加操作，如选择文件 */
  children?: ReactNode
  /** 占满纵向 flex 容器的剩余高度，缺省撑到页面底部 */
  fill?: boolean
}

// 基准高度写成定值，日志内容不会把容器撑高
const fillHeight = 'min-h-0 flex-[1_1_25rem]'

// 比缺省高度少一行
const withChildren = 'h-[calc(100dvh-18.5rem)] min-h-75 max-md:h-[calc(100dvh-16rem)]'

/** 工具栏带清空按钮的日志 */
export default function ClearableLog({
  path,
  service,
  clear = () => (path ? file.truncate(path) : systemctl.clearLog(service ?? '')),
  children,
  fill,
}: ClearableLogProps) {
  const logRef = useRef<LogHandle>(null)

  const handleClear = async () => {
    await clear()
    logRef.current?.clear()
    message.success($gettext('Cleared successfully'))
  }

  const renderLog = (className?: string) => (
    <RealtimeLog
      ref={logRef}
      path={path}
      service={service}
      className={className}
      onClear={handleClear}
    />
  )
  if (!children) return renderLog(fill ? fillHeight : undefined)

  return (
    <Flex vertical gap="medium" className={fill ? fillHeight : undefined}>
      <Flex wrap gap="small">
        {children}
      </Flex>
      {renderLog(fill ? 'min-h-0 flex-1' : withChildren)}
    </Flex>
  )
}
