import { useMemoizedFn } from 'ahooks'
import { Spin } from 'antd'
import type * as Monaco from 'monaco-editor'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { usePx } from '@/design/scale'
import { useRetained } from '@/hooks/useRetained'
import { useThemeStore } from '@/stores'
import { getMonaco } from '@/utils/monaco'
import { getEditorTheme } from '@/utils/monaco/theme'

interface DiffEditorProps {
  original: string
  modified: string
  onModifiedChange?: (value: string) => void
  lang?: string
  /** CSS 高度 */
  height?: string
}

export default function DiffEditor({
  original,
  modified,
  onModifiedChange,
  lang = 'yaml',
  height = '60vh',
}: DiffEditorProps) {
  const fontSize = usePx()(14)
  const theme = getEditorTheme(
    lang,
    useThemeStore((state) => state.darkMode),
  )
  const container = useRef<HTMLDivElement>(null)
  const instance = useRef<{
    monaco: typeof Monaco
    editor: Monaco.editor.IStandaloneDiffEditor
    models: Monaco.editor.IDiffEditorModel
  }>(undefined)
  const [ready, setReady] = useState(false)
  // 编辑器当前内容对应的 original 与 modified
  const synced = useRef({ original, modified })

  const handleChange = useMemoizedFn((next: string) => {
    if (next === synced.current.modified) return
    synced.current.modified = next
    onModifiedChange?.(next)
  })

  useRetained(() => {
    const element = container.current!
    let disposed = false

    void getMonaco(useThemeStore.getState().locale).then((monaco) => {
      // 加载期间组件可能已移除
      if (disposed) return
      const models = {
        original: monaco.editor.createModel(original, lang),
        modified: monaco.editor.createModel(modified, lang),
      }
      const editor = monaco.editor.createDiffEditor(element, {
        theme,
        fontSize,
        smoothScrolling: true,
        renderSideBySide: true,
        enableSplitViewResizing: true,
        originalEditable: false,
      })
      editor.setModel(models)
      models.modified.onDidChangeContent(() => handleChange(models.modified.getValue()))
      instance.current = { monaco, editor, models }
      setReady(true)
    })

    return () => {
      disposed = true
      if (!instance.current) return
      const { editor, models } = instance.current
      editor.dispose()
      models.original.dispose()
      models.modified.dispose()
    }
  })

  // 须在提交时同步写入，延后会覆盖期间输入的内容
  useLayoutEffect(() => {
    if (!ready) return
    const { models } = instance.current!
    const previous = synced.current
    synced.current = { original, modified }
    if (original !== previous.original) models.original.setValue(original)
    if (modified !== previous.modified) models.modified.setValue(modified)
  }, [ready, original, modified])

  useEffect(() => {
    if (!ready) return
    const { monaco, editor, models } = instance.current!
    monaco.editor.setModelLanguage(models.original, lang)
    monaco.editor.setModelLanguage(models.modified, lang)
    editor.updateOptions({ fontSize })
  }, [ready, lang, fontSize])

  // automaticLayout 在移除时会按零宽重排，随后释放便报错
  useEffect(() => {
    if (!ready) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry!.contentRect.width) instance.current!.editor.layout()
    })
    observer.observe(container.current!)
    return () => observer.disconnect()
  }, [ready])

  // 主题全局共享，标签页重新显示时也要重设
  useEffect(() => {
    if (ready) instance.current!.monaco.editor.setTheme(theme)
  }, [ready, theme])

  return (
    <div
      className="relative w-full overflow-hidden rounded-md border border-border-default"
      style={{ height }}
    >
      {!ready && (
        <div className="absolute inset-0 flex items-center justify-center">
          <Spin />
        </div>
      )}
      <div ref={container} className="size-full" />
    </div>
  )
}
