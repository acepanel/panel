import { useMemoizedFn } from 'ahooks'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { loadMonoFont } from '@/utils/monoFont'

import type { LogLine } from './LogEngine'

// 视口外上下各多渲染的行数
const OVERSCAN = 15
// 离底多近算跟随，离顶多近加载更早的日志
const BOTTOM_THRESHOLD = 30
const TOP_THRESHOLD = 60

/** 最后一个上边缘不超过 y 的行 */
function indexAt(tops: number[], y: number) {
  let low = 0
  let high = Math.max(0, tops.length - 2)
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (tops[middle]! <= y) low = middle
    else high = middle - 1
  }
  return low
}

interface Options {
  lines: LogLine[]
  lineHeight: number
  wrap: boolean
  /** 跟随时始终贴底，否则视口顶部的行保持不动 */
  following: boolean
  onFollowingChange: (following: boolean) => void
  onReachTop: () => void
}

/** 日志虚拟滚动，不换行时行高固定，换行时用实测高度 */
export function useVirtualLines({
  lines,
  lineHeight,
  wrap,
  following,
  onFollowingChange,
  onReachTop,
}: Options) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  // 视口顶部的行，布局变化后据此复位
  const anchor = useRef({ id: 0, offset: 0 })
  // 由代码写入的 scrollTop，用来认出不是用户触发的滚动事件
  const written = useRef(-1)
  const [scrollTop, setScrollTop] = useState(0)
  const [viewport, setViewport] = useState({ width: 0, height: 0 })
  const [fontReady, setFontReady] = useState(false)

  // 影响换行结果的条件变化后，旧的实测高度作废
  const layout = `${lineHeight}/${viewport.width}/${fontReady}`
  const [measured, setMeasured] = useState(() => ({
    layout,
    heights: new WeakMap<LogLine, number>(),
  }))

  // 各行的上边缘，末项为总高
  const tops = useMemo(() => {
    const heights = wrap && measured.layout === layout ? measured.heights : undefined
    const result = [0]
    let top = 0
    for (const line of lines) {
      top += heights?.get(line) ?? lineHeight
      result.push(top)
    }
    return result
  }, [lines, lineHeight, wrap, layout, measured])

  const total = tops.at(-1)!
  const firstId = lines[0]?.id ?? 0
  const overscan = OVERSCAN * lineHeight
  const top = following ? total - viewport.height : scrollTop
  const start = indexAt(tops, top - overscan)
  const end = indexAt(tops, top + viewport.height + overscan) + 1
  const visible = useMemo(() => lines.slice(start, end), [lines, start, end])

  const topOf = (id: number) => {
    const index = id - firstId
    // 已被裁掉的行按单行高度估算
    return index < 0 ? index * lineHeight : (tops[index] ?? 0)
  }
  const pickAnchor = (y: number) => {
    const index = indexAt(tops, y)
    anchor.current = { id: firstId + index, offset: y - tops[index]! }
  }
  const write = (y: number) => {
    const el = scrollRef.current!
    el.scrollTop = y
    written.current = el.scrollTop
    return el.scrollTop
  }
  // 只精确到行，滚动未跨行时不重新渲染
  const syncScrollTop = (y: number) => setScrollTop(Math.floor(y / lineHeight) * lineHeight)

  const reposition = useMemoizedFn(() => {
    if (following) pickAnchor(write(total))
    else syncScrollTop(write(topOf(anchor.current.id) + anchor.current.offset))
  })
  useLayoutEffect(reposition, [reposition, tops, following, viewport])

  const measure = useMemoizedFn(() => {
    if (!wrap) return
    const heights = measured.layout === layout ? measured.heights : new WeakMap<LogLine, number>()
    let added = false
    for (const [i, line] of visible.entries()) {
      if (heights.has(line)) continue
      const height = (listRef.current!.children[i] as HTMLElement).offsetHeight
      // 元素不可见时测得 0，留待下次测量
      if (!height) continue
      heights.set(line, height)
      added = true
    }
    if (added) setMeasured({ layout, heights })
  })
  useLayoutEffect(measure, [measure, visible, wrap, layout])

  useEffect(() => {
    const el = scrollRef.current!
    const observer = new ResizeObserver(() =>
      setViewport({ width: el.clientWidth, height: el.clientHeight }),
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    void loadMonoFont().then(() => setFontReady(true))
  }, [])

  const handleScroll = () => {
    const el = scrollRef.current
    // 隐藏后才到的滚动事件，读到的位置无效
    if (!el?.clientHeight) return
    const y = el.scrollTop
    const own = y === written.current
    written.current = -1
    if (own) return
    pickAnchor(y)
    syncScrollTop(y)
    // 容器变高触发的滚动早于 viewport 更新
    onFollowingChange(total - y - el.clientHeight < BOTTOM_THRESHOLD)
    if (y < TOP_THRESHOLD) onReachTop()
  }

  // 停在已加载内容的开头，不触发翻页
  const scrollToTop = () => {
    anchor.current = { id: firstId, offset: 0 }
    syncScrollTop(write(0))
  }

  const scrollToCenter = (id: number) => {
    const index = id - firstId
    const y = tops[index]!
    const actual = write(y - (viewport.height - (tops[index + 1]! - y)) / 2)
    anchor.current = { id, offset: actual - y }
    syncScrollTop(actual)
  }

  return {
    scrollRef,
    listRef,
    visible,
    total,
    offset: tops[start]!,
    handleScroll,
    scrollToTop,
    scrollToCenter,
  }
}
