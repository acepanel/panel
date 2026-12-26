import { useRef } from 'react'

import { selectActiveSelected, useFileStore } from '@/stores'

import { useBoxSelection } from './useBoxSelection'

/** 当前标签的选中项，paths 为列表的全部路径，按显示顺序 */
export function useSelection(paths: string[]) {
  const selected = useFileStore(selectActiveSelected)
  const { activeTabId, setSelected } = useFileStore.getState()
  const selectedSet = new Set(selected)
  // 键盘与 Shift 连选的起点和当前位置
  const cursor = useRef({ anchor: '', focus: '' })

  const select = (paths: string[]) => setSelected(activeTabId, paths)
  const boxSelection = useBoxSelection(selected, select)

  const selectOne = (full: string) => {
    cursor.current = { anchor: full, focus: full }
    select([full])
  }

  const toggle = (full: string) => {
    cursor.current = { anchor: full, focus: full }
    select(selectedSet.has(full) ? selected.filter((path) => path !== full) : [...selected, full])
  }

  /** 位置已不在选中项里时取最后选中的一项 */
  const indexOf = (full: string) => paths.indexOf(selectedSet.has(full) ? full : selected.at(-1)!)

  const rangeOf = (from: number, to: number) =>
    paths.slice(Math.min(from, to), Math.max(from, to) + 1)

  /** 从起点连选到 full，保留已有的选中项 */
  const selectTo = (full: string) => {
    const anchor = indexOf(cursor.current.anchor)
    cursor.current = { anchor: paths[anchor]!, focus: full }
    select([...new Set([...selected, ...rangeOf(anchor, paths.indexOf(full))])])
  }

  /** 移到第几项，extend 时从起点连选到该项 */
  const moveTo = (index: number, extend: boolean) => {
    const full = paths[index]
    if (full === undefined) return
    const anchor = extend ? indexOf(cursor.current.anchor) : -1
    if (anchor === -1) {
      selectOne(full)
    } else {
      cursor.current = { anchor: paths[anchor]!, focus: full }
      select(rangeOf(anchor, index))
    }
    boxSelection.container.current
      ?.querySelector(`[data-path="${CSS.escape(full)}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  const moveBy = (step: number, extend: boolean) => {
    const index = indexOf(cursor.current.focus)
    moveTo(index === -1 ? 0 : index + step, extend)
  }

  return {
    ...boxSelection,
    selected,
    selectedSet,
    select,
    selectOne,
    selectTo,
    toggle,
    moveTo,
    moveBy,
  }
}
