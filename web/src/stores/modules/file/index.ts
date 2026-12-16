import api from '@/api/panel/file'
import type { FileFavorite, Marked } from '@/views/file/types'

export interface FileTab {
  id: string
  label: string
  path: string
  keyword: string
  sub: boolean // 搜索是否包含子目录
  history: string[]
  historyCursor: number
}

export interface FileState {
  tabs: FileTab[]
  activeTabId: string
  showHidden: boolean
  viewType: 'list' | 'grid'
  sortKey: string
  sortOrder: 'asc' | 'desc'
  // 已按后端排序，本地仅作缓存
  favorites: FileFavorite[]
  clipboard: {
    marked: Marked[]
    markedType: 'copy' | 'move'
  }
  // 以标签页 id 为键
  selected: Record<string, string[]>
}

const getLabelFromPath = (path: string): string => {
  if (path === '/') return '/'
  return path.split('/').pop() || '/'
}

const generateTabId = (): string => `tab-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`

const createNewTab = (path: string): FileTab => ({
  id: generateTabId(),
  label: getLabelFromPath(path),
  path,
  keyword: '',
  sub: false,
  history: [path],
  historyCursor: 0,
})

export const useFileStore = defineStore('file', {
  state: (): FileState => {
    const initialTab = createNewTab('/opt')
    return {
      tabs: [initialTab],
      activeTabId: initialTab.id,
      showHidden: false,
      viewType: 'list',
      sortKey: '',
      sortOrder: 'asc',
      favorites: [],
      clipboard: {
        marked: [],
        markedType: 'copy',
      },
      selected: {},
    }
  },
  getters: {
    sort(): string {
      if (!this.sortKey) return ''
      return this.sortOrder === 'desc' ? `-${this.sortKey}` : this.sortKey
    },
    activeTab(): FileTab | undefined {
      return this.tabs.find((t) => t.id === this.activeTabId)
    },
    isFavorite: (state) => (path: string) => state.favorites.some((f) => f.path === path),
    activeSelected(): string[] {
      return this.selected[this.activeTabId] ?? []
    },
  },
  actions: {
    createTab(path?: string) {
      const tabPath = path ?? this.activeTab?.path ?? '/opt'
      const tab = createNewTab(tabPath)
      this.tabs.push(tab)
      this.activeTabId = tab.id
    },
    closeTab(tabId: string) {
      if (this.tabs.length <= 1) return
      const index = this.tabs.findIndex((t) => t.id === tabId)
      if (index === -1) return
      this.tabs.splice(index, 1)
      delete this.selected[tabId]
      if (this.activeTabId === tabId) {
        const newIndex = Math.min(index, this.tabs.length - 1)
        this.activeTabId = this.tabs[newIndex]!.id
      }
    },
    switchTab(tabId: string) {
      if (this.tabs.some((t) => t.id === tabId)) {
        this.activeTabId = tabId
      }
    },
    updateTabPath(tabId: string, path: string) {
      const tab = this.tabs.find((t) => t.id === tabId)
      if (!tab) return
      tab.path = path
      tab.label = getLabelFromPath(path)
      tab.keyword = ''
      tab.sub = false
      this.pushHistory(tabId, path)
    },
    pushHistory(tabId: string, path: string) {
      const tab = this.tabs.find((t) => t.id === tabId)
      if (!tab) return
      if (tab.history[tab.historyCursor] === path) return
      tab.history.splice(tab.historyCursor + 1)
      tab.history.push(path)
      tab.historyCursor = tab.history.length - 1
      if (tab.history.length > 100) {
        const excess = tab.history.length - 100
        tab.history.splice(0, excess)
        tab.historyCursor -= excess
      }
    },
    historyBack(tabId: string) {
      const tab = this.tabs.find((t) => t.id === tabId)
      if (!tab || tab.historyCursor <= 0) return
      tab.historyCursor--
      tab.path = tab.history[tab.historyCursor] ?? '/'
      tab.label = getLabelFromPath(tab.path)
      tab.keyword = ''
      tab.sub = false
    },
    historyForward(tabId: string) {
      const tab = this.tabs.find((t) => t.id === tabId)
      if (!tab || tab.historyCursor >= tab.history.length - 1) return
      tab.historyCursor++
      tab.path = tab.history[tab.historyCursor] ?? '/'
      tab.label = getLabelFromPath(tab.path)
      tab.keyword = ''
      tab.sub = false
    },
    setClipboard(marked: Marked[], markedType: 'copy' | 'move') {
      this.clipboard.marked = marked
      this.clipboard.markedType = markedType
    },
    clearClipboard() {
      this.clipboard.marked = []
    },
    toggleShowHidden() {
      this.showHidden = !this.showHidden
    },
    toggleViewType() {
      this.viewType = this.viewType === 'list' ? 'grid' : 'list'
    },
    async loadFavorites() {
      this.favorites = await api.favoriteList()
    },
    // 返回操作后是否已收藏
    async toggleFavorite(path: string): Promise<boolean> {
      const exist = this.favorites.find((f) => f.path === path)
      if (exist) {
        await api.favoriteDelete(exist.id)
        this.favorites = this.favorites.filter((f) => f.id !== exist.id)
        return false
      }
      this.favorites.push(await api.favoriteCreate(path))
      return true
    },
    async updateFavoriteRemark(id: number, remark: string) {
      await api.favoriteUpdate(id, remark)
      const favorite = this.favorites.find((f) => f.id === id)
      if (favorite) favorite.remark = remark
    },
    // 按当前列表顺序保存排序
    async sortFavorites() {
      await api.favoriteOrder(this.favorites.map((f) => f.id))
    },
    setSort(key: string) {
      if (this.sortKey === key) {
        if (this.sortOrder === 'asc') {
          this.sortOrder = 'desc'
        } else {
          this.sortKey = ''
          this.sortOrder = 'asc'
        }
      } else {
        this.sortKey = key
        this.sortOrder = 'asc'
      }
    },
  },
  // 选中项与剪贴板仅在本次会话有效
  persist: {
    pick: ['tabs', 'activeTabId', 'favorites', 'showHidden', 'viewType', 'sortKey', 'sortOrder'],
    afterHydrate(ctx: any) {
      const store = ctx.store as ReturnType<typeof useFileStore>
      if (!store.tabs || store.tabs.length === 0) {
        const tab = createNewTab('/opt')
        store.tabs = [tab]
        store.activeTabId = tab.id
      } else if (!store.tabs.some((t) => t.id === store.activeTabId)) {
        store.activeTabId = store.tabs[0]!.id
      }
      // 清除旧版本存在标签页里的选中项
      store.tabs.forEach((t: FileTab & { selected?: string[] }) => delete t.selected)
    },
  },
})
