import { Empty, Spin } from 'antd'
import clsx from 'clsx'
import { memo, useImperativeHandle, type Ref } from 'react'
import { useStore } from 'zustand'

import { $gettext } from '@/utils/gettext'

import { parseAnsi } from './ansi'
import type { LogEngine, LogLine } from './LogEngine'
import { keywordPattern } from './search'
import { useVirtualLines } from './useVirtualLines'

interface LogRowProps {
  line: LogLine
  wrap: boolean
  keyword: string
  /** 搜索当前停在这一行 */
  current: boolean
}

const LogRow = memo(function LogRow({ line, wrap, keyword, current }: LogRowProps) {
  const matched = keyword && keywordPattern(keyword).test(line.text)
  return (
    <div
      className={clsx(
        'cursor-text px-3 select-text',
        wrap ? 'min-h-[1lh] break-all whitespace-pre-wrap' : 'h-[1lh] whitespace-pre',
        current
          ? 'bg-warning-subtle shadow-[inset_3px_0_0_var(--color-warning-solid)]'
          : 'hover:bg-white/5',
      )}
    >
      {matched
        ? // 命中行只标出关键词，不着色，奇数项是关键词
          line.text.split(keywordPattern(keyword)).map((text, i) =>
            i % 2 ? (
              <mark
                key={i}
                className={clsx(
                  'rounded-xs text-black',
                  current ? 'bg-warning-solid' : 'bg-warning-solid/60',
                )}
              >
                {text}
              </mark>
            ) : (
              text
            ),
          )
        : parseAnsi(line.ansi).map(({ text, style }, i) => (
            <span key={i} style={style}>
              {text}
            </span>
          ))}
    </div>
  )
})

export interface LogLinesHandle {
  scrollToTop: () => void
  scrollToCenter: (id: number) => void
}

interface LogLinesProps {
  engine: LogEngine
  fontSize: number
  wrap: boolean
  following: boolean
  onFollowingChange: (following: boolean) => void
  keyword: string
  matchedId: number | null
  ref: Ref<LogLinesHandle>
}

export default function LogLines({
  engine,
  fontSize,
  wrap,
  following,
  onFollowingChange,
  keyword,
  matchedId,
  ref,
}: LogLinesProps) {
  const lines = useStore(engine.store, (state) => state.lines)
  const loading = useStore(engine.store, (state) => state.loading)
  // 取整数像素，保证虚拟定位与实际渲染一致
  const lineHeight = Math.round(fontSize * 1.5)
  const { scrollRef, listRef, visible, total, offset, handleScroll, scrollToTop, scrollToCenter } =
    useVirtualLines({
      lines,
      lineHeight,
      wrap,
      following,
      onFollowingChange,
      onReachTop: () => void engine.loadOlder(),
    })
  useImperativeHandle(ref, () => ({ scrollToTop, scrollToCenter }))

  return (
    <div
      ref={scrollRef}
      // 滚动位置自行维护，关闭浏览器的滚动锚定以免重复补偿
      className="min-h-0 flex-1 [scrollbar-width:thin] overflow-auto py-1 font-mono tabular-nums scheme-dark [overflow-anchor:none]"
      style={{ fontSize, lineHeight: `${lineHeight}px` }}
      onScroll={handleScroll}
    >
      {loading ? (
        <div className="flex justify-center py-6">
          <Spin />
        </div>
      ) : lines.length ? (
        // 外层撑出总高，内层只放可视行
        <div style={{ height: total }}>
          <div
            ref={listRef}
            className={wrap ? undefined : 'w-max min-w-full'}
            style={{ transform: `translateY(${offset}px)` }}
          >
            {visible.map((line) => (
              <LogRow
                key={line.id}
                line={line}
                wrap={wrap}
                keyword={keyword}
                current={line.id === matchedId}
              />
            ))}
          </div>
        </div>
      ) : (
        <Empty description={$gettext('No logs available')} />
      )}
    </div>
  )
}
