import { createGettext as vue3Gettext } from 'vue3-gettext'

// 各语言译文，由 gettext:compile 生成
const translations = import.meta.glob<Record<string, object>>('@/locales/*.json', {
  import: 'default',
})

export const locales = {
  en: 'English',
  zh_CN: '简体中文',
  zh_TW: '繁體中文',
  ru_RU: 'Русский',
  vi_VN: 'Tiếng Việt',
}

export const gettext: any = vue3Gettext({
  availableLanguages: locales,
  defaultLanguage: 'zh_CN',
  silent: true,
})

export function $gettext(msgid: string, params?: Record<string, string | number>) {
  return gettext.$gettext(msgid, params)
}

export function $ngettext(
  msgid: string,
  plural: string,
  n: number,
  params?: Record<string, string | number>,
) {
  return gettext.$ngettext(msgid, plural, n, params)
}

export async function setCurrent(language: string) {
  gettext.translations = (await translations[`/src/locales/${language}.json`]?.()) ?? {}
  gettext.current = language
}
