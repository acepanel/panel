import { Empty, Spin } from 'antd'
import clsx from 'clsx'
import type * as Monaco from 'monaco-editor'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { useResponsive } from '@/hooks/useResponsive'
import { useRetained } from '@/hooks/useRetained'
import {
  editorModels,
  selectActiveEditorTab,
  useEditorStore,
  useThemeStore,
  type EditorSettings,
} from '@/stores'
import { $gettext } from '@/utils/gettext'
import { getMonaco } from '@/utils/monaco'
import { getEditorTheme } from '@/utils/monaco/theme'

import EditorTabs from './EditorTabs'

// 手机上固定自动换行、不显示小地图
const toOptions = (
  { minimap, wordWrap, bracketPairColorization, guides, ...options }: EditorSettings,
  isMobile: boolean,
): Monaco.editor.IEditorOptions & Monaco.editor.IGlobalEditorOptions => ({
  ...options,
  wordWrap: isMobile ? 'on' : wordWrap,
  minimap: { enabled: minimap && !isMobile },
  bracketPairColorization: { enabled: bracketPairColorization },
  guides: { indentation: guides, bracketPairs: guides },
})

const openModel = (monaco: typeof Monaco, path: string) => {
  const opened = editorModels.get(path)
  if (opened) return opened

  const { originalContent, language } = useEditorStore
    .getState()
    .tabs.find((tab) => tab.path === path)!
  const model = monaco.editor.createModel(originalContent, language)
  editorModels.set(path, model)
  return model
}

/** 各标签的滚动位置、光标与选区 */
const viewStates = new WeakMap<
  Monaco.editor.ITextModel,
  Monaco.editor.ICodeEditorViewState | null
>()

type Editor = Monaco.editor.IStandaloneCodeEditor

interface EditorPaneProps {
  /** 窗口未最小化 */
  active: boolean
  /** 载入完成前为 null */
  ref: Ref<Editor | null>
}

export default function EditorPane({ active, ref }: EditorPaneProps) {
  const { isMobile } = useResponsive()
  const container = useRef<HTMLDivElement>(null)
  const [instance, setInstance] = useState<{
    monaco: typeof Monaco
    editor: Editor
  }>()
  const settings = useEditorStore((state) => state.settings)
  const darkMode = useThemeStore((state) => state.darkMode)
  const { path, language, loading } = useEditorStore(
    useShallow((state) => {
      const tab = selectActiveEditorTab(state)
      return { path: tab?.path, language: tab?.language ?? '', loading: tab?.loading }
    }),
  )

  useImperativeHandle<Editor | null, Editor | null>(ref, () => instance?.editor ?? null, [instance])

  useRetained(() => {
    const element = container.current!
    let editor: Editor | undefined
    let disposed = false

    void getMonaco(useThemeStore.getState().locale).then((monaco) => {
      // 加载期间组件可能已移除
      if (disposed) return
      editor = monaco.editor.create(element, { model: null, automaticLayout: true })
      editor.onDidChangeModelContent(() => {
        const { activeTabPath, syncModified } = useEditorStore.getState()
        if (activeTabPath) syncModified(activeTabPath)
      })
      editor.onDidChangeCursorPosition(({ position }) => {
        const { activeTabPath, updateCursor } = useEditorStore.getState()
        if (activeTabPath) updateCursor(activeTabPath, position.lineNumber, position.column)
      })
      setInstance({ monaco, editor })
    })

    return () => {
      disposed = true
      editor?.dispose()
      useEditorStore.getState().closeAllTabs()
    }
  })

  // 须先于正文创建，缩进设置才能生效
  useEffect(
    () => instance?.editor.updateOptions(toOptions(settings, isMobile)),
    [instance, settings, isMobile],
  )

  // 载入完成前的输入会被正文覆盖
  useEffect(() => instance?.editor.updateOptions({ readOnly: loading }), [instance, loading])

  useEffect(() => {
    if (!instance) return
    const { monaco, editor } = instance
    const previous = editor.getModel()
    const model = path ? openModel(monaco, path) : null
    if (model === previous) return
    if (previous) viewStates.set(previous, editor.saveViewState())
    editor.setModel(model)
    if (model) editor.restoreViewState(viewStates.get(model) ?? null)
  }, [instance, path])

  // 打开、切换文件和还原窗口后直接可输入，手机上会弹出键盘
  useEffect(() => {
    if (path && active && !isMobile) instance?.editor.focus()
  }, [instance, path, active, isMobile])

  // 主题全局共享，标签页重新显示时也要重设
  useEffect(() => {
    if (!instance || !path) return
    const { monaco, editor } = instance
    monaco.editor.setModelLanguage(editor.getModel()!, language)
    monaco.editor.setTheme(getEditorTheme(language, darkMode))
  }, [instance, path, language, darkMode])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {path && <EditorTabs />}
      <div className="relative min-h-0 flex-1">
        <div ref={container} className={clsx('size-full', !path && 'hidden')} />
        {!path && (
          <div className="flex h-full items-center justify-center">
            <Empty description={$gettext('Select a file to edit')} />
          </div>
        )}
        {path && (loading || !instance) && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-bg-elevated/60">
            <Spin />
          </div>
        )}
      </div>
    </div>
  )
}
