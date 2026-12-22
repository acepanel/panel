import type { GlobalTheme, GlobalThemeOverrides, NDateLocale, NLocale } from 'naive-ui'
import {
  darkTheme,
  dateEnUS,
  dateRuRU,
  dateViVN,
  dateZhCN,
  dateZhTW,
  enUS,
  lightTheme,
  ruRU,
  viVN,
  zhCN,
  zhTW,
} from 'naive-ui'

import { darkThemeOverrides, lightThemeOverrides, mobileThemeOverrides } from '@/design'

import { defaultSettings } from './helpers'

type ThemeState = Theme.Setting

const locales: Record<string, { locale: NLocale; dateLocale: NDateLocale }> = {
  en: { locale: enUS, dateLocale: dateEnUS },
  zh_CN: { locale: zhCN, dateLocale: dateZhCN },
  zh_TW: { locale: zhTW, dateLocale: dateZhTW },
  ru_RU: { locale: ruRU, dateLocale: dateRuRU },
  vi_VN: { locale: viVN, dateLocale: dateViVN },
}

export const useThemeStore = defineStore('theme', {
  state: (): ThemeState => defaultSettings(),
  getters: {
    naiveTheme(): GlobalTheme {
      return this.darkMode ? darkTheme : lightTheme
    },
    naiveThemeOverrides(): GlobalThemeOverrides {
      const base = this.darkMode ? darkThemeOverrides : lightThemeOverrides
      return this.isMobile ? { ...base, ...mobileThemeOverrides } : base
    },
    naiveLocale(): NLocale {
      return locales[this.locale]?.locale ?? enUS
    },
    naiveDateLocale(): NDateLocale {
      return locales[this.locale]?.dateLocale ?? dateEnUS
    },
  },
  actions: {
    setIsMobile(isMobile: boolean) {
      this.isMobile = isMobile
    },
    setDarkMode(darkMode: boolean) {
      this.darkMode = darkMode
      this.applyDarkClass()
    },
    toggleDarkMode() {
      this.setDarkMode(!this.darkMode)
    },
    /** 同步 html.dark class，CSS 变量据此切换 */
    applyDarkClass() {
      if (typeof document === 'undefined') return
      document.documentElement.classList.toggle('dark', this.darkMode)
    },
    toggleCollapsed() {
      this.sider.collapsed = !this.sider.collapsed
    },
    setCollapsed(collapsed: boolean) {
      this.sider.collapsed = collapsed
    },
    setLocale(locale: string) {
      this.locale = locale
    },
    setName(name: string) {
      this.name = name
    },
    setLogo(logo: string) {
      this.logo = logo
    },
  },
  persist: {
    pick: ['darkMode', 'sider.collapsed', 'locale', 'name'],
  },
})
