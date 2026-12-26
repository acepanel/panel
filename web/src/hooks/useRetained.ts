import { createContext, useContext, useEffect, useRef } from 'react'

/** 一个标签页内跨越隐藏保留的资源，由 KeepAlivePage 创建 */
export class PageScope {
  visible = true
  private disposers = new Set<() => void>()

  readonly path: string

  constructor(path: string) {
    this.path = path
  }

  setVisible(visible: boolean) {
    this.visible = visible
  }

  /** 登记资源，返回释放函数 */
  own(cleanup: () => void) {
    const dispose = () => {
      if (this.disposers.delete(dispose)) cleanup()
    }
    this.disposers.add(dispose)
    return dispose
  }

  disposeAll() {
    this.disposers.forEach((dispose) => dispose())
  }
}

export const PageScopeContext = createContext(new PageScope(''))

/** 同 useEffect(setup, [])，但标签页隐藏时不清理，组件移除时才清理 */
export function useRetained(setup: () => () => void) {
  const page = useContext(PageScopeContext)
  const dispose = useRef<() => void>(undefined)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => {
    // StrictMode 模拟卸载后立即重新挂载，资源沿用
    clearTimeout(timer.current)
    dispose.current ??= page.own(setup())
    return () => {
      // 隐藏时保留，由 KeepAlivePage 在移除时释放
      if (page.visible) timer.current = setTimeout(() => dispose.current?.())
    }
    // oxlint-disable-next-line react/exhaustive-deps
  }, [])
}
