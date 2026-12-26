import { useRef, type MouseEvent } from 'react'

/** 是否点在列表空白处，弹层内的事件也会冒泡到列表，须排除 */
export const isBlankArea = ({ currentTarget, target }: MouseEvent<HTMLElement>) =>
  currentTarget.contains(target as Node) &&
  !(target as Element).closest('[data-path], [data-no-select]')

interface Point {
  x: number
  y: number
}

/** 鼠标框选，按 data-path 识别项目，坐标均相对于滚动内容 */
export function useBoxSelection(selected: string[], onSelect: (paths: string[]) => void) {
  const container = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)

  const handleMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !isBlankArea(event)) return
    const el = event.currentTarget
    const rect = el.getBoundingClientRect()
    // 按在滚动条上
    if (event.clientX > rect.left + el.clientWidth || event.clientY > rect.top + el.clientHeight)
      return

    const toContent = (x: number, y: number): Point => ({
      x: x - rect.left + el.scrollLeft,
      y: y - rect.top + el.scrollTop,
    })
    // 选框不超出内容，否则会撑大滚动范围
    const { scrollWidth, scrollHeight } = el
    const start = toContent(event.clientX, event.clientY)
    let end = start

    // 位置只在按下时量一次
    const items = Array.from(el.querySelectorAll<HTMLElement>('[data-path]'), (item) => {
      const { left, top, right, bottom } = item.getBoundingClientRect()
      return {
        path: item.dataset.path!,
        from: toContent(left, top),
        to: toContent(right, bottom),
      }
    })

    // 按住 Ctrl 或 Cmd 时在已有选中项上追加
    const base = event.ctrlKey || event.metaKey ? selected : []
    let current = new Set(base)
    if (base.length === 0) onSelect([])

    const update = () => {
      frame = 0
      const left = Math.min(start.x, end.x)
      const top = Math.min(start.y, end.y)
      const right = Math.max(start.x, end.x)
      const bottom = Math.max(start.y, end.y)
      const { style } = box.current!
      style.display = 'block'
      style.translate = `${left}px ${top}px`
      style.width = `${right - left}px`
      style.height = `${bottom - top}px`

      const hits = items.filter(
        ({ from, to }) => to.x >= left && from.x <= right && to.y >= top && from.y <= bottom,
      )
      const next = [...new Set([...base, ...hits.map(({ path }) => path)])]
      if (next.length === current.size && next.every((path) => current.has(path))) return
      current = new Set(next)
      onSelect(next)
    }

    let frame = 0
    const handleMove = (move: globalThis.MouseEvent) => {
      const { x, y } = toContent(move.clientX, move.clientY)
      end = {
        x: Math.min(Math.max(x, 0), scrollWidth),
        y: Math.min(Math.max(y, 0), scrollHeight),
      }
      frame ||= requestAnimationFrame(update)
    }
    const handleUp = () => {
      document.removeEventListener('mousemove', handleMove)
      document.removeEventListener('mouseup', handleUp)
      if (frame) {
        cancelAnimationFrame(frame)
        update()
      }
      box.current!.style.display = 'none'
    }

    // 拖动可能移出列表
    document.addEventListener('mousemove', handleMove)
    document.addEventListener('mouseup', handleUp)
  }

  return { container, box, handleMouseDown }
}
