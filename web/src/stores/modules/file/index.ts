import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import api from '@/api/panel/file'
import type { FileFavorite, Marked } from '@/views/file/types'

interface FileTab {
  id: string
  label: string
  path: string
  keyword: string
  /** 搜索是否包含子目录 */
  sub: boolean
  history: string[]
  historyCursor: number
}

interface FileState {
  tabs: FileTab[]
  activeTabId: string
  showHidden: boolean
  viewType: 'list' | 'grid'
  sortKey: string
  sortOrder: 'asc' | 'desc'
  /** 已按后端排序 */
  favorites: FileFavorite[]
  clipboard: { marked: Marked[]; markedType: 'copy' | 'move' }
  /** 以标签页 id 为键 */
  selected: Record<string, string[]>
  createTab: (path?: string) => void
  closeTab: (id: string) => void
  switchTab: (id: string) => void
  updateTabPath: (id: string, path: string) => void
  updateTab: (id: string, patch: Partial<Pick<FileTab, 'keyword' | 'sub'>>) => void
  historyBack: (id: string) => void
  historyForward: (id: string) => void
  setSelected: (id: string, paths: string[]) => void
  setClipboard: (marked: Marked[], markedType: 'copy' | 'move') => void
  clearClipboard: () => void
  toggleShowHidden: () => void
  toggleViewType: () => void
  /** 依次切换升序、降序、不排序 */
  setSort: (key: string) => void
  loadFavorites: () => Promise<void>
  /** 返回操作后是否已收藏 */
  toggleFavorite: (path: string) => Promise<boolean>
  updateFavoriteRemark: (id: number, remark: string) => Promise<void>
  /** 按给定顺序保存，失败时恢复原顺序 */
  sortFavorites: (favorites: FileFavorite[]) => Promise<void>
}

// 新标签页的缺省目录
const DEFAULT_PATH = '/opt'
const HISTORY_LIMIT = 100

// 转到某个目录，搜索条件随之清空
const locate = (path: string) => ({
  path,
  label: path.split('/').pop() || '/',
  keyword: '',
  sub: false,
})

const newTab = (path: string): FileTab => ({
  id: `tab-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
  ...locate(path),
  history: [path],
  historyCursor: 0,
})

// 前进记录在访问新目录后丢弃
const visit = ({ history, historyCursor }: FileTab, path: string) => {
  const next = [...history.slice(0, historyCursor + 1), path].slice(-HISTORY_LIMIT)
  return { history: next, historyCursor: next.length - 1 }
}

const initialTab = newTab(DEFAULT_PATH)
const noSelection: string[] = []

export const selectActiveTab = ({ tabs, activeTabId }: Pick<FileState, 'tabs' | 'activeTabId'>) =>
  tabs.find((tab) => tab.id === activeTabId)

/** 列表接口的排序参数，降序加前缀 - */
export const selectSort = ({ sortKey, sortOrder }: Pick<FileState, 'sortKey' | 'sortOrder'>) =>
  sortKey && sortOrder === 'desc' ? `-${sortKey}` : sortKey

export const selectActiveSelected = ({
  selected,
  activeTabId,
}: Pick<FileState, 'selected' | 'activeTabId'>) => selected[activeTabId] ?? noSelection

export const useFileStore = create<FileState>()(
  persist(
    (set, get) => {
      const patchTab = (id: string, patch: (tab: FileTab) => Partial<FileTab>) =>
        set(({ tabs }) => ({
          tabs: tabs.map((tab) => (tab.id === id ? { ...tab, ...patch(tab) } : tab)),
        }))

      const setSelected = (id: string, paths: string[]) =>
        set(({ selected }) => ({ selected: { ...selected, [id]: paths } }))

      // 沿历史记录移动，越界时不动
      const travel = (id: string, step: number) => {
        patchTab(id, ({ history, historyCursor }) => {
          const path = history[historyCursor + step]
          return path === undefined ? {} : { ...locate(path), historyCursor: historyCursor + step }
        })
        setSelected(id, [])
      }

      return {
        tabs: [initialTab],
        activeTabId: initialTab.id,
        showHidden: false,
        viewType: 'list',
        sortKey: '',
        sortOrder: 'asc',
        favorites: [],
        clipboard: { marked: [], markedType: 'copy' },
        selected: {},
        createTab: (path = selectActiveTab(get())?.path ?? DEFAULT_PATH) => {
          const tab = newTab(path)
          set(({ tabs }) => ({ tabs: [...tabs, tab], activeTabId: tab.id }))
        },
        closeTab: (id) =>
          set((state) => {
            if (state.tabs.length <= 1) return state
            const index = state.tabs.findIndex((tab) => tab.id === id)
            const tabs = state.tabs.filter((tab) => tab.id !== id)
            const { [id]: _, ...selected } = state.selected
            const next = tabs[Math.min(index, tabs.length - 1)]!
            return {
              tabs,
              selected,
              activeTabId: state.activeTabId === id ? next.id : state.activeTabId,
            }
          }),
        switchTab: (id) => set({ activeTabId: id }),
        updateTabPath: (id, path) => {
          if (get().tabs.some((tab) => tab.id === id && tab.path === path)) return
          patchTab(id, (tab) => ({ ...locate(path), ...visit(tab, path) }))
          setSelected(id, [])
        },
        updateTab: (id, patch) => patchTab(id, () => patch),
        historyBack: (id) => travel(id, -1),
        historyForward: (id) => travel(id, 1),
        setSelected,
        setClipboard: (marked, markedType) => set({ clipboard: { marked, markedType } }),
        clearClipboard: () => set(({ clipboard }) => ({ clipboard: { ...clipboard, marked: [] } })),
        toggleShowHidden: () => set(({ showHidden }) => ({ showHidden: !showHidden })),
        toggleViewType: () =>
          set(({ viewType }) => ({ viewType: viewType === 'list' ? 'grid' : 'list' })),
        setSort: (key) =>
          set(({ sortKey, sortOrder }) => {
            if (sortKey !== key) return { sortKey: key, sortOrder: 'asc' }
            return sortOrder === 'asc' ? { sortOrder: 'desc' } : { sortKey: '', sortOrder: 'asc' }
          }),
        loadFavorites: async () => {
          set({ favorites: await api.favoriteList() })
        },
        toggleFavorite: async (path) => {
          const exist = get().favorites.find((favorite) => favorite.path === path)
          if (exist) {
            await api.favoriteDelete(exist.id)
            set(({ favorites }) => ({ favorites: favorites.filter(({ id }) => id !== exist.id) }))
            return false
          }
          const created: FileFavorite = await api.favoriteCreate(path)
          set(({ favorites }) => ({ favorites: [...favorites, created] }))
          return true
        },
        updateFavoriteRemark: async (id, remark) => {
          await api.favoriteUpdate(id, remark)
          set(({ favorites }) => ({
            favorites: favorites.map((item) => (item.id === id ? { ...item, remark } : item)),
          }))
        },
        sortFavorites: async (favorites) => {
          const previous = get().favorites
          set({ favorites })
          try {
            await api.favoriteOrder(favorites.map(({ id }) => id))
          } catch (error) {
            set({ favorites: previous })
            throw error
          }
        },
      }
    },
    {
      name: 'file',
      // 选中项与剪贴板仅在本次会话有效
      partialize: ({ tabs, activeTabId, showHidden, viewType, sortKey, sortOrder }) => ({
        tabs,
        activeTabId,
        showHidden,
        viewType,
        sortKey,
        sortOrder,
      }),
    },
  ),
)
