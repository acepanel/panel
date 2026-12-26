/** 主题在 setupThemes 中定义 */
export const getEditorTheme = (lang: string, dark: boolean) =>
  `panel-${lang === 'nginx' ? 'nginx-' : ''}${dark ? 'dark' : 'light'}`
