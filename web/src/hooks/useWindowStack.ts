import { useId, useLayoutEffect } from 'react'
import { create } from 'zustand'

// 低于 antd 弹层的起始层级 1000
const BASE_Z = 900

const useOpened = create<{ ids: string[] }>(() => ({ ids: [] }))

const dock = document.createElement('div')
dock.className =
  'fixed right-4 bottom-4 z-999 flex max-w-[calc(100%-2rem)] flex-row-reverse flex-wrap gap-2 max-md:right-2 max-md:bottom-20'
dock.dataset.dock = ''
document.body.append(dock)

/** 有未最小化的窗口 */
export const hasOpenWindow = () => useOpened.getState().ids.length > 0

/** 登记窗口，后打开或还原的在上，遮罩用 zIndex - 1 */
export function useWindowStack(open: boolean, minimized: boolean) {
  const id = useId()
  const index = useOpened(({ ids }) => ids.indexOf(id))
  const visible = open && !minimized

  useLayoutEffect(() => {
    if (!visible) return
    useOpened.setState(({ ids }) => ({ ids: [...ids, id] }))
    return () => useOpened.setState(({ ids }) => ({ ids: ids.filter((item) => item !== id) }))
  }, [id, visible])

  return { zIndex: BASE_Z + 2 * Math.max(0, index) + 1, dock }
}
