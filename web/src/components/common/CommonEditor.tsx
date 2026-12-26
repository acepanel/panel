import { useMemoizedFn } from 'ahooks'
import { Spin } from 'antd'
import type * as Monaco from 'monaco-editor'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'

import { usePx } from '@/design/scale'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { useResponsive } from '@/hooks/useResponsive'
import { useRetained } from '@/hooks/useRetained'
import { useThemeStore } from '@/stores'
import { getMonaco } from '@/utils/monaco'
import { getEditorTheme } from '@/utils/monaco/theme'

interface CommonEditorProps {
  value?: string
  onChange?: (value: string) => void
  lang?: string
  /** CSS 高度 */
  height?: string
  readOnly?: boolean
  /** 按 Ctrl/⌘+S 时触发，缺省提交所在表单 */
  onSave?: () => unknown
}

export default function CommonEditor({
  value = '',
  onChange,
  lang = 'ini',
  height = '60vh',
  readOnly = false,
  onSave,
}: CommonEditorProps) {
  const { isMobile } = useResponsive()
  const fontSize = usePx()(14)
  const [, runSave] = useAsyncPending()
  const theme = getEditorTheme(
    lang,
    useThemeStore((state) => state.darkMode),
  )
  const container = useRef<HTMLDivElement>(null)
  const instance = useRef<{
    monaco: typeof Monaco
    editor: Monaco.editor.IStandaloneCodeEditor
  }>(undefined)
  const [ready, setReady] = useState(false)
  // 编辑器当前内容对应的 value
  const synced = useRef(value)

  const handleChange = useMemoizedFn((next: string) => {
    if (next === synced.current) return
    synced.current = next
    onChange?.(next)
  })

  useRetained(() => {
    const element = container.current!
    let disposed = false

    void getMonaco(useThemeStore.getState().locale).then((monaco) => {
      // 加载期间组件可能已移除
      if (disposed) return
      const editor = monaco.editor.create(element, {
        value,
        language: lang,
        theme,
        readOnly,
        fontSize,
        automaticLayout: true,
        smoothScrolling: true,
        formatOnPaste: true,
        formatOnType: true,
      })
      editor.onDidChangeModelContent(() => handleChange(editor.getValue()))
      instance.current = { monaco, editor }
      setReady(true)
    })

    return () => {
      disposed = true
      instance.current?.editor.dispose()
    }
  })

  // 须在提交时同步写入，延后会覆盖期间输入的内容
  useLayoutEffect(() => {
    if (!ready || value === synced.current) return
    synced.current = value
    instance.current!.editor.setValue(value)
  }, [ready, value])

  useEffect(() => {
    if (!ready) return
    const { monaco, editor } = instance.current!
    monaco.editor.setModelLanguage(editor.getModel()!, lang)
    editor.updateOptions({
      readOnly,
      fontSize,
      minimap: { enabled: !isMobile && !readOnly },
      wordWrap: isMobile ? 'on' : 'off',
    })
  }, [ready, lang, readOnly, fontSize, isMobile])

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (readOnly || !(e.ctrlKey || e.metaKey) || e.key !== 's') return
    e.preventDefault()
    if (onSave) return void runSave(onSave)
    e.currentTarget.closest('form')?.querySelector<HTMLElement>('button[type="submit"]')?.click()
  }

  // 主题全局共享，标签页重新显示时也要重设
  useEffect(() => {
    if (ready) instance.current!.monaco.editor.setTheme(theme)
  }, [ready, theme])

  return (
    <div
      data-editor
      className="relative w-full overflow-hidden rounded-md border border-border-default"
      style={{ height }}
      onKeyDown={handleKeyDown}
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
