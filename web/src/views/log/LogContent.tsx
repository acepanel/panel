import { DownOutlined, UpOutlined } from '@ant-design/icons'
import { useSize } from 'ahooks'
import { Button } from 'antd'
import clsx from 'clsx'
import { useLayoutEffect, useRef, useState } from 'react'

import { $gettext } from '@/utils/gettext'

interface LogContentProps {
  msg: string
  fields?: Record<string, unknown>
}

const isError = (key: string) => key === 'err' || key === 'error'

const format = (value: unknown, indent?: number) =>
  typeof value === 'object' ? JSON.stringify(value, null, indent) : String(value)

/** 消息和附加字段排成一行，放不下时可展开 */
export default function LogContent({ msg, fields = {} }: LogContentProps) {
  const [expanded, setExpanded] = useState(false)
  const line = useRef<HTMLDivElement>(null)
  const width = useSize(line)?.width
  const [overflow, setOverflow] = useState(false)

  useLayoutEffect(() => {
    const { scrollWidth, clientWidth } = line.current!
    setOverflow(expanded || scrollWidth > clientWidth)
  }, [expanded, width])

  // 错误最先看到
  const entries = Object.entries(fields).toSorted(
    ([a], [b]) => Number(isError(b)) - Number(isError(a)),
  )

  return (
    <div className="flex items-start gap-1">
      <div
        ref={line}
        className={clsx('min-w-0 flex-1', expanded ? 'break-all whitespace-pre-wrap' : 'truncate')}
      >
        {msg}
        {entries.map(([key, value]) => (
          <span
            key={key}
            className={clsx(
              expanded ? 'block' : 'ms-3',
              isError(key) ? 'text-error' : 'text-text-secondary',
            )}
          >
            {`${key}: ${format(value, expanded ? 2 : undefined)}`}
          </span>
        ))}
      </div>
      {overflow && (
        <Button
          type="text"
          size="small"
          className="-my-px max-md:-my-1.5 max-md:size-8"
          icon={expanded ? <UpOutlined /> : <DownOutlined />}
          title={$gettext('Details')}
          aria-label={$gettext('Details')}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        />
      )}
    </div>
  )
}
