// nginx 使用 monaco-editor-nginx 注册的主题
export function getEditorTheme(lang: string, dark: boolean) {
  return (lang === 'nginx' ? 'nginx-theme' : 'vs') + (dark ? '-dark' : '')
}
