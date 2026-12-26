import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

import { loadingBar } from '@/utils/feedback/loadingBar'
import { navigate } from '@/utils/router'

interface TabItem {
  path: string
  title: string
  /** 固定的标签页切走后保活 */
  keepAlive: boolean
}

interface TabState {
  tabs: TabItem[]
  /** 各页面选中的页内标签，以路径为键 */
  views: Record<string, string>
  reloading: boolean
  addTab: (tab: TabItem) => void
  setView: (path: string, view: string) => void
  pinTab: (path: string, keepAlive: boolean) => void
  /** 重新挂载当前页面，未保存的修改先询问 */
  reloadTab: () => Promise<void>
  removeTab: (path: string) => Promise<void>
  removeOther: (path: string) => Promise<void>
  removeLeft: (path: string) => Promise<void>
  removeRight: (path: string) => Promise<void>
  resetTabs: () => void
}

const guards = new Map<string, () => Promise<boolean>>()

/** 关闭或重新加载标签前先执行 check，返回 false 时取消。返回取消登记的函数 */
export function registerBeforeClose(path: string, check: () => Promise<boolean>) {
  guards.set(path, check)
  return () => {
    if (guards.get(path) === check) guards.delete(path)
  }
}

export const useTabStore = create<TabState>()(
  persist(
    (set, get) => {
      const indexOf = (path: string) => get().tabs.findIndex((tab) => tab.path === path)

      const forgetViews = () => {
        const { tabs, views } = get()
        const kept = Object.entries(views).filter(([path]) => tabs.some((tab) => tab.path === path))
        set({ views: Object.fromEntries(kept) })
      }

      // 只留下 keep 选中的标签，当前页被关掉时转到 fallback
      const closeExcept = async (
        keep: (tab: TabItem, index: number) => boolean,
        fallback: string,
      ) => {
        const kept = get().tabs.filter(keep)
        for (const tab of get().tabs) {
          const check = !kept.includes(tab) && guards.get(tab.path)
          if (check && !(await check())) return
        }
        set({ tabs: kept })
        if (!kept.some((tab) => tab.path === window.location.pathname)) await navigate(fallback)
        // 跳转后再清，避免正在关闭的页面切回缺省标签
        forgetViews()
      }

      return {
        tabs: [],
        views: {},
        reloading: false,
        addTab: (tab) => {
          if (indexOf(tab.path) === -1) set({ tabs: [...get().tabs, tab] })
        },
        setView: (path, view) => set({ views: { ...get().views, [path]: view } }),
        pinTab: (path, keepAlive) =>
          set({
            tabs: get().tabs.map((tab) => (tab.path === path ? { ...tab, keepAlive } : tab)),
          }),
        reloadTab: async () => {
          const check = guards.get(window.location.pathname)
          if (check && !(await check())) return
          loadingBar.start()
          set({ reloading: true })
          // 等旧页面的查询缓存回收后再挂载
          setTimeout(() => {
            set({ reloading: false })
            loadingBar.finish()
          }, 100)
        },
        removeTab: (path) => {
          const { tabs } = get()
          const index = indexOf(path)
          const fallback = tabs[index - 1] ?? tabs[index + 1]
          return closeExcept((tab) => tab.path !== path, fallback?.path ?? '/')
        },
        removeOther: (path) => closeExcept((tab) => tab.path === path, path),
        removeLeft: (path) => {
          const start = indexOf(path)
          return closeExcept((_, index) => index >= start, path)
        },
        removeRight: (path) => {
          const end = indexOf(path)
          return closeExcept((_, index) => index <= end, path)
        },
        resetTabs: () => set({ tabs: [], views: {} }),
      }
    },
    {
      name: 'tab',
      storage: createJSONStorage(() => sessionStorage),
      partialize: ({ tabs, views }) => ({ tabs, views }),
    },
  ),
)
