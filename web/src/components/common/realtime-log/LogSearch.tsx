import { CloseOutlined, DownOutlined, UpOutlined } from '@ant-design/icons'
import { Button, Flex, Input } from 'antd'
import { useMemo } from 'react'
import { useStore } from 'zustand'

import { $gettext } from '@/utils/gettext'

import type { LogEngine } from './LogEngine'
import { searchLines } from './search'

interface LogSearchProps {
  engine: LogEngine
  keyword: string
  onKeywordChange: (keyword: string) => void
  matchedId: number | null
  onMatch: (id: number | null) => void
  onClose: () => void
}

/** 工具栏下方的搜索行，从最新的一处开始，回车往旧、Shift+回车往新 */
export default function LogSearch({
  engine,
  keyword,
  onKeywordChange,
  matchedId,
  onMatch,
  onClose,
}: LogSearchProps) {
  const lines = useStore(engine.store, (state) => state.lines)
  const matches = useMemo(() => searchLines(lines, keyword), [lines, keyword])
  // 按 id 定位，不受翻页与裁剪影响
  const current = matches.findIndex((line) => line.id === matchedId)

  const go = (step: 1 | -1) => {
    if (!matches.length) return
    const next = current < 0 ? matches.length - 1 : current + step
    onMatch(matches[(next + matches.length) % matches.length]!.id)
  }

  const handleChange = (value: string) => {
    onKeywordChange(value)
    onMatch(searchLines(lines, value).at(-1)?.id ?? null)
  }

  return (
    <Flex
      align="center"
      gap="small"
      className="shrink-0 border-b border-border-default px-3 py-1.5"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        // 不关闭所在弹窗
        e.stopPropagation()
        onClose()
      }}
    >
      <Input
        autoFocus
        size="small"
        className="min-w-0 flex-1 md:max-w-80"
        value={keyword}
        placeholder={$gettext('Search')}
        onChange={(e) => handleChange(e.target.value)}
        onPressEnter={(e) => {
          // 不提交所在表单
          e.preventDefault()
          if (!e.nativeEvent.isComposing) go(e.shiftKey ? 1 : -1)
        }}
      />
      <span className="shrink-0 text-text-secondary tabular-nums">
        {current + 1}/{matches.length}
      </span>
      <Flex className="gap-0.5">
        <Button
          type="text"
          size="small"
          icon={<UpOutlined />}
          title={$gettext('Previous')}
          disabled={!matches.length}
          onClick={() => go(-1)}
        />
        <Button
          type="text"
          size="small"
          icon={<DownOutlined />}
          title={$gettext('Next')}
          disabled={!matches.length}
          onClick={() => go(1)}
        />
        <Button
          type="text"
          size="small"
          icon={<CloseOutlined />}
          title={$gettext('Close')}
          onClick={onClose}
        />
      </Flex>
      <span className="ms-auto text-xs text-text-tertiary max-md:hidden">
        {$gettext('Only loaded logs are searched')}
      </span>
    </Flex>
  )
}
