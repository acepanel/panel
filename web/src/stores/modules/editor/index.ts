import { languageByPath } from '@/utils/file'

export interface EditorTab {
  path: string
  name: string
  content: string
  originalContent: string
  language: string
  modified: boolean
  loading: boolean
  lineEnding: 'LF' | 'CRLF'
  encoding: string
  cursorLine: number
  cursorColumn: number
}

export interface EditorSettings {
  tabSize: number
  insertSpaces: boolean
  wordWrap: 'on' | 'off' | 'wordWrapColumn' | 'bounded'
  fontSize: number
  minimap: boolean
  lineNumbers: 'on' | 'off' | 'relative' | 'interval'
  renderWhitespace: 'none' | 'boundary' | 'selection' | 'trailing' | 'all'
  cursorBlinking: 'blink' | 'smooth' | 'phase' | 'expand' | 'solid'
  cursorStyle: 'line' | 'block' | 'underline' | 'line-thin' | 'block-outline' | 'underline-thin'
  smoothScrolling: boolean
  mouseWheelZoom: boolean
  bracketPairColorization: boolean
  guides: boolean
  folding: boolean
  formatOnPaste: boolean
  formatOnType: boolean
}

export interface EditorState {
  tabs: EditorTab[]
  activeTabPath: string | null
  settings: EditorSettings
  rootPath: string // 文件树根目录
}

const defaultSettings: EditorSettings = {
  tabSize: 4,
  insertSpaces: true,
  wordWrap: 'on',
  fontSize: 14,
  minimap: true,
  lineNumbers: 'on',
  renderWhitespace: 'selection',
  cursorBlinking: 'blink',
  cursorStyle: 'line',
  smoothScrolling: true,
  mouseWheelZoom: true,
  bracketPairColorization: true,
  guides: true,
  folding: true,
  formatOnPaste: false,
  formatOnType: false,
}

export const useEditorStore = defineStore('editor', {
  state: (): EditorState => ({
    tabs: [],
    activeTabPath: null,
    settings: { ...defaultSettings },
    rootPath: '/',
  }),

  getters: {
    activeTab(): EditorTab | null {
      if (!this.activeTabPath) return null
      return this.tabs.find((tab) => tab.path === this.activeTabPath) || null
    },

    hasUnsavedFiles(): boolean {
      return this.tabs.some((tab) => tab.modified)
    },

    unsavedTabs(): EditorTab[] {
      return this.tabs.filter((tab) => tab.modified)
    },
  },

  actions: {
    openFile(path: string, content: string = '', encoding: string = 'utf-8') {
      const existingTab = this.tabs.find((tab) => tab.path === path)
      if (existingTab) {
        this.activeTabPath = path
        return existingTab
      }

      const lineEnding = content.includes('\r\n') ? 'CRLF' : 'LF'

      const newTab: EditorTab = {
        path,
        name: path.split('/').pop() || path,
        content,
        originalContent: content,
        language: languageByPath(path),
        modified: false,
        loading: false,
        lineEnding,
        encoding,
        cursorLine: 1,
        cursorColumn: 1,
      }

      this.tabs.push(newTab)
      this.activeTabPath = path
      return newTab
    },

    closeTab(path: string) {
      const index = this.tabs.findIndex((tab) => tab.path === path)
      if (index === -1) return

      this.tabs.splice(index, 1)

      if (this.activeTabPath === path) {
        if (this.tabs.length === 0) {
          this.activeTabPath = null
        } else if (index >= this.tabs.length) {
          this.activeTabPath = this.tabs[this.tabs.length - 1]?.path ?? null
        } else {
          this.activeTabPath = this.tabs[index]?.path ?? null
        }
      }
    },

    closeAllTabs() {
      this.tabs = []
      this.activeTabPath = null
    },

    closeOtherTabs(path: string) {
      this.tabs = this.tabs.filter((tab) => tab.path === path)
      this.activeTabPath = path
    },

    closeSavedTabs() {
      this.tabs = this.tabs.filter((tab) => tab.modified)
      if (this.tabs.length === 0) {
        this.activeTabPath = null
      } else if (!this.tabs.find((tab) => tab.path === this.activeTabPath)) {
        this.activeTabPath = this.tabs[0]?.path ?? null
      }
    },

    switchTab(path: string) {
      if (this.tabs.find((tab) => tab.path === path)) {
        this.activeTabPath = path
      }
    },

    updateContent(path: string, content: string) {
      const tab = this.tabs.find((t) => t.path === path)
      if (tab) {
        tab.content = content
        // 忽略行分隔符差异
        const normalizedContent = content.replace(/\r\n/g, '\n')
        const normalizedOriginal = tab.originalContent.replace(/\r\n/g, '\n')
        tab.modified = normalizedContent !== normalizedOriginal
      }
    },

    markSaved(path: string) {
      const tab = this.tabs.find((t) => t.path === path)
      if (tab) {
        tab.originalContent = tab.content
        tab.modified = false
      }
    },

    // 统一为当前 lineEnding，兼容粘贴带入的异种换行
    contentForSave(path: string): string {
      const tab = this.tabs.find((t) => t.path === path)
      if (!tab) return ''
      const lf = tab.content.replace(/\r\n?/g, '\n')
      return tab.lineEnding === 'CRLF' ? lf.replace(/\n/g, '\r\n') : lf
    },

    updateCursor(path: string, line: number, column: number) {
      const tab = this.tabs.find((t) => t.path === path)
      if (tab) {
        tab.cursorLine = line
        tab.cursorColumn = column
      }
    },

    updateLineEnding(path: string, lineEnding: 'LF' | 'CRLF') {
      const tab = this.tabs.find((t) => t.path === path)
      if (tab && tab.lineEnding !== lineEnding) {
        tab.lineEnding = lineEnding
      }
    },

    updateEncoding(path: string, encoding: string) {
      const tab = this.tabs.find((t) => t.path === path)
      if (tab && tab.encoding !== encoding) {
        tab.encoding = encoding
        // 编码变更须保存后才生效
        tab.modified = true
      }
    },

    renameTab(oldPath: string, newPath: string) {
      const tab = this.tabs.find((t) => t.path === oldPath)
      if (!tab) return
      tab.path = newPath
      tab.name = newPath.split('/').pop() || newPath
      tab.language = languageByPath(newPath)
      if (this.activeTabPath === oldPath) {
        this.activeTabPath = newPath
      }
    },

    // 关闭该路径及其子路径的标签页
    closePath(path: string) {
      const stale = this.tabs
        .filter((t) => t.path === path || t.path.startsWith(path + '/'))
        .map((t) => t.path)
      stale.forEach((p) => this.closeTab(p))
    },

    // 将该路径及其子路径的标签页迁移到新路径
    movePath(oldPath: string, newPath: string) {
      for (const tab of this.tabs) {
        if (tab.path === oldPath) {
          this.renameTab(oldPath, newPath)
        } else if (tab.path.startsWith(oldPath + '/')) {
          this.renameTab(tab.path, newPath + tab.path.slice(oldPath.length))
        }
      }
    },

    updateLanguage(path: string, language: string) {
      const tab = this.tabs.find((t) => t.path === path)
      if (tab) {
        tab.language = language
      }
    },

    setLoading(path: string, loading: boolean) {
      const tab = this.tabs.find((t) => t.path === path)
      if (tab) {
        tab.loading = loading
      }
    },

    updateSettings(settings: Partial<EditorSettings>) {
      this.settings = { ...this.settings, ...settings }
    },

    setRootPath(path: string) {
      this.rootPath = path
    },

    reloadFile(path: string, content: string, encoding?: string) {
      const tab = this.tabs.find((t) => t.path === path)
      if (tab) {
        tab.content = content
        tab.originalContent = content
        tab.modified = false
        tab.lineEnding = content.includes('\r\n') ? 'CRLF' : 'LF'
        if (encoding) tab.encoding = encoding
      }
    },

    reorderTabs(fromIndex: number, toIndex: number) {
      if (fromIndex === toIndex) return
      if (fromIndex < 0 || fromIndex >= this.tabs.length) return
      if (toIndex < 0 || toIndex >= this.tabs.length) return

      const [movedTab] = this.tabs.splice(fromIndex, 1)
      if (movedTab) this.tabs.splice(toIndex, 0, movedTab)
    },
  },

  persist: {
    pick: ['settings', 'rootPath'],
  },
})
