import type * as Monaco from 'monaco-editor'

let loading: Promise<typeof Monaco> | undefined

async function loadMonacoLocale(locale: string) {
  if (locale === 'zh_CN') await import('monaco-editor/nls/lang/zh-cn.js')
  if (locale === 'zh_TW') await import('monaco-editor/nls/lang/zh-tw.js')
  if (locale === 'ru_RU') await import('monaco-editor/nls/lang/ru.js')
}

async function setupMonacoWorkers() {
  if (self.MonacoEnvironment) return

  const [editorWorker, jsonWorker, cssWorker, htmlWorker, tsWorker] = await Promise.all([
    import('monaco-editor/editor/editor.worker.js?worker'),
    import('monaco-editor/language/json/json.worker.js?worker'),
    import('monaco-editor/language/css/css.worker.js?worker'),
    import('monaco-editor/language/html/html.worker.js?worker'),
    import('monaco-editor/language/typescript/ts.worker.js?worker'),
  ])

  self.MonacoEnvironment = {
    getWorker(_: any, label: string) {
      if (label === 'json') {
        return new jsonWorker.default()
      }
      if (label === 'css' || label === 'scss' || label === 'less') {
        return new cssWorker.default()
      }
      if (label === 'html' || label === 'handlebars' || label === 'razor') {
        return new htmlWorker.default()
      }
      if (label === 'typescript' || label === 'javascript') {
        return new tsWorker.default()
      }
      return new editorWorker.default()
    },
  }
}

async function setupThemes(monaco: typeof Monaco) {
  const nginx = await import('monaco-editor-nginx/esm/conf.js')
  // 底色与页面一致，自带的灰底在深蓝卡片上很突兀
  const colors = { 'editor.background': '#0b0f17', 'editor.lineHighlightBorder': '#2a3447' }
  const { defineTheme } = monaco.editor
  defineTheme('panel-light', { base: 'vs', inherit: true, rules: [], colors: {} })
  defineTheme('panel-dark', { base: 'vs-dark', inherit: true, rules: [], colors })
  defineTheme('panel-nginx-light', nginx.themeConfig)
  defineTheme('panel-nginx-dark', { ...nginx.themeDarkConfig, colors })
}

function setupConfigLanguages(monaco: typeof Monaco) {
  const configuration: Monaco.languages.LanguageConfiguration = {
    comments: { lineComment: '#' },
    brackets: [['{', '}']],
    autoClosingPairs: [
      { open: '{', close: '}' },
      { open: '"', close: '"' },
    ],
    surroundingPairs: [
      { open: '{', close: '}' },
      { open: '"', close: '"' },
    ],
  }

  for (const id of ['nginx', 'apache', 'apacheconf']) {
    monaco.languages.register({ id })
    monaco.languages.setLanguageConfiguration(id, configuration)
  }

  monaco.languages.onLanguage('nginx', () => void import('monaco-editor-nginx'))
}

/** 触摸正文时补发被 monaco 拦下的 mousedown，antd 靠它收起弹层 */
function forwardTouch(editor: Monaco.editor.ICodeEditor) {
  const container = editor.getContainerDomNode()
  container.addEventListener(
    'touchstart',
    () => container.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })),
    { passive: true },
  )
}

async function loadMonaco(locale?: string) {
  if (locale) await loadMonacoLocale(locale)
  await setupMonacoWorkers()

  const monaco = await import('monaco-editor')
  await setupThemes(monaco)
  setupConfigLanguages(monaco)
  monaco.editor.onDidCreateEditor(forwardTouch)
  return monaco
}

export function getMonaco(locale?: string): Promise<typeof Monaco> {
  return (loading ??= loadMonaco(locale))
}
