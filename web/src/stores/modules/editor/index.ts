import type { editor } from 'monaco-editor'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { scaled } from '@/design/scale'
import { getFilename, languageByPath } from '@/utils/file'

/** 正文在 monaco model 里，这里只有状态 */
interface EditorTab {
  path: string
  name: string
  /** 上次加载或保存时的内容，换行符统一为 LF */
  originalContent: string
  originalLineEnding: 'LF' | 'CRLF'
  originalEncoding: string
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

interface EditorState {
  tabs: EditorTab[]
  activeTabPath: string | null
  settings: EditorSettings
  /** 已打开则切换，否则新增空标签 */
  openFile: (path: string) => void
  switchTab: (path: string) => void
  closeTab: (path: string) => void
  closeAllTabs: () => void
  closeOtherTabs: (path: string) => void
  closeSavedTabs: () => void
  /** 关闭该路径及其子路径的标签 */
  closePath: (path: string) => void
  /** 将该路径及其子路径的标签迁移到新路径 */
  movePath: (from: string, to: string) => void
  reorderTabs: (from: number, to: number) => void
  /** 磁盘内容载入后更新，不传编码则不变 */
  reloadFile: (path: string, content: string, encoding?: string) => void
  markSaved: (path: string, content: string) => void
  /** 正文变化后重新判断是否有修改 */
  syncModified: (path: string) => void
  setLoading: (path: string, loading: boolean) => void
  updateCursor: (path: string, cursorLine: number, cursorColumn: number) => void
  updateLineEnding: (path: string, lineEnding: EditorTab['lineEnding']) => void
  updateEncoding: (path: string, encoding: string) => void
  updateLanguage: (path: string, language: string) => void
  updateSettings: (settings: Partial<EditorSettings>) => void
}

const newTab = (path: string): EditorTab => ({
  path,
  name: getFilename(path),
  originalContent: '',
  originalLineEnding: 'LF',
  originalEncoding: 'utf-8',
  language: languageByPath(path),
  modified: false,
  loading: false,
  lineEnding: 'LF',
  encoding: 'utf-8',
  cursorLine: 1,
  cursorColumn: 1,
})

/** 正文与撤销历史，以路径为键，随标签改名和释放 */
export const editorModels = new Map<string, editor.ITextModel>()

/** 正文、换行符、编码任一与磁盘上的不同 */
const isModified = (tab: EditorTab) => {
  if (tab.lineEnding !== tab.originalLineEnding || tab.encoding !== tab.originalEncoding)
    return true
  const model = editorModels.get(tab.path)
  const content = tab.originalContent
  // 1 即 EndOfLinePreference.LF，先比长度以免每次输入都取全文
  return !!model && (model.getValueLength(1) !== content.length || model.getValue(1) !== content)
}

const isWithin = (path: string, parent: string) => path === parent || path.startsWith(`${parent}/`)

/** from 改名为 to 后 path 的新路径，不受影响则原样返回 */
export const movedPath = (path: string, from: string, to: string) =>
  isWithin(path, from) ? to + path.slice(from.length) : path

export const selectActiveEditorTab = ({
  tabs,
  activeTabPath,
}: Pick<EditorState, 'tabs' | 'activeTabPath'>) => tabs.find((tab) => tab.path === activeTabPath)

/** 有未保存修改的文件 */
export const selectUnsavedPaths = ({ tabs }: Pick<EditorState, 'tabs'>) =>
  tabs.filter((tab) => tab.modified).map((tab) => tab.path)

export const useEditorStore = create<EditorState>()(
  persist(
    (set, get) => {
      const patchTab = (path: string, patch: Partial<EditorTab>) =>
        set(({ tabs }) => ({
          tabs: tabs.map((tab) => (tab.path === path ? { ...tab, ...patch } : tab)),
        }))

      const findTab = (path: string) => get().tabs.find((tab) => tab.path === path)

      const syncModified = (path: string) => {
        const tab = findTab(path)
        if (!tab) return
        const modified = isModified(tab)
        if (modified !== tab.modified) patchTab(path, { modified })
      }

      // 当前标签被关闭时激活原位置上的下一个，没有则取最后一个
      const closeWhere = (closing: (tab: EditorTab) => boolean) => {
        const { tabs, activeTabPath } = get()
        const rest = tabs.filter((tab) => !closing(tab))
        const index = tabs.findIndex((tab) => tab.path === activeTabPath)
        const next = tabs.slice(index).find((tab) => !closing(tab)) ?? rest.at(-1)
        set({ tabs: rest, activeTabPath: next?.path ?? null })
        for (const { path } of tabs.filter(closing)) {
          editorModels.get(path)?.dispose()
          editorModels.delete(path)
        }
      }

      return {
        tabs: [],
        activeTabPath: null,
        settings: {
          tabSize: 4,
          insertSpaces: true,
          wordWrap: 'on',
          fontSize: scaled(14),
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
        },
        openFile: (path) =>
          set(({ tabs }) => ({
            tabs: tabs.some((tab) => tab.path === path) ? tabs : [...tabs, newTab(path)],
            activeTabPath: path,
          })),
        switchTab: (path) => set({ activeTabPath: path }),
        closeTab: (path) => closeWhere((tab) => tab.path === path),
        closeAllTabs: () => closeWhere(() => true),
        closeOtherTabs: (path) => closeWhere((tab) => tab.path !== path),
        closeSavedTabs: () => closeWhere((tab) => !tab.modified),
        closePath: (path) => closeWhere((tab) => isWithin(tab.path, path)),
        movePath: (from, to) => {
          // 目标已被覆盖，两边路径重合时留下有未保存修改的
          const dropped = get().tabs.filter(({ path, modified }) => {
            if (isWithin(path, to)) return !modified || findTab(movedPath(path, to, from))?.modified
            return !modified && isWithin(path, from) && findTab(movedPath(path, from, to))?.modified
          })
          closeWhere((tab) => dropped.some(({ path }) => path === tab.path))
          for (const [path, model] of Array.from(editorModels)) {
            editorModels.delete(path)
            editorModels.set(movedPath(path, from, to), model)
          }
          set(({ tabs, activeTabPath }) => ({
            tabs: tabs.map((tab) => {
              const path = movedPath(tab.path, from, to)
              if (path === tab.path) return tab
              return { ...tab, path, name: getFilename(path), language: languageByPath(path) }
            }),
            activeTabPath: activeTabPath && movedPath(activeTabPath, from, to),
          }))
        },
        reorderTabs: (from, to) =>
          set(({ tabs }) => {
            const next = tabs.toSpliced(from, 1)
            next.splice(to, 0, tabs[from]!)
            return { tabs: next }
          }),
        reloadFile: (path, content, encoding = findTab(path)!.encoding) => {
          const originalContent = content.replace(/\r\n?/g, '\n')
          const lineEnding = content.includes('\r\n') ? 'CRLF' : 'LF'
          patchTab(path, {
            originalContent,
            originalLineEnding: lineEnding,
            originalEncoding: encoding,
            lineEnding,
            encoding,
            modified: false,
          })
          editorModels.get(path)?.setValue(originalContent)
        },
        // 保存期间可能又有输入
        markSaved: (path, content) => {
          const tab = findTab(path)
          if (!tab) return
          patchTab(path, {
            originalContent: content,
            originalLineEnding: tab.lineEnding,
            originalEncoding: tab.encoding,
          })
          syncModified(path)
        },
        syncModified,
        setLoading: (path, loading) => patchTab(path, { loading }),
        updateCursor: (path, cursorLine, cursorColumn) =>
          patchTab(path, { cursorLine, cursorColumn }),
        updateLineEnding: (path, lineEnding) => {
          patchTab(path, { lineEnding })
          syncModified(path)
        },
        updateEncoding: (path, encoding) => {
          patchTab(path, { encoding })
          syncModified(path)
        },
        updateLanguage: (path, language) => patchTab(path, { language }),
        updateSettings: (settings) =>
          set((state) => ({ settings: { ...state.settings, ...settings } })),
      }
    },
    { name: 'editor', partialize: ({ settings }) => ({ settings }) },
  ),
)

const confirmLeave = (event: BeforeUnloadEvent) => event.preventDefault()

// 有未保存的文件时，刷新或关闭浏览器前提示
useEditorStore.subscribe((state) => {
  if (state.tabs.some((tab) => tab.modified)) window.addEventListener('beforeunload', confirmLeave)
  else window.removeEventListener('beforeunload', confirmLeave)
})
