import type { ConfigProviderProps } from 'antd'
import dayjs from 'dayjs'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'

import { setCurrent } from '@/utils/gettext'

type AntdLocale = ConfigProviderProps['locale']

interface LocalePack {
  default: any
}

// antd 与 dayjs 的语言包，用到时加载
const locales: Record<string, () => Promise<LocalePack[]>> = {
  zh_CN: () => Promise.all([import('antd/locale/zh_CN'), import('dayjs/locale/zh-cn')]),
  zh_TW: () => Promise.all([import('antd/locale/zh_TW'), import('dayjs/locale/zh-tw')]),
  ru_RU: () => Promise.all([import('antd/locale/ru_RU'), import('dayjs/locale/ru')]),
  vi_VN: () => Promise.all([import('antd/locale/vi_VN'), import('dayjs/locale/vi')]),
  en: () => Promise.all([import('antd/locale/en_US'), import('dayjs/locale/en')]),
}

interface ThemeState {
  darkMode: boolean
  /** 桌面端侧边栏是否折叠 */
  collapsed: boolean
  /** 手机端侧边栏抽屉是否打开 */
  drawerOpen: boolean
  locale: string
  /** 与 locale 对应的 antd 语言包 */
  antdLocale?: AntdLocale
  name: string
  logo: string
  toggleDarkMode: () => void
  setCollapsed: (collapsed: boolean) => void
  setDrawerOpen: (drawerOpen: boolean) => void
  /** 载入译文后切换，整棵界面随之重新挂载 */
  setLocale: (locale: string) => Promise<void>
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      darkMode: false,
      collapsed: false,
      drawerOpen: false,
      locale: 'zh_CN',
      name: 'AcePanel',
      logo: '',
      toggleDarkMode: () => set((state) => ({ darkMode: !state.darkMode })),
      setCollapsed: (collapsed) => set({ collapsed }),
      setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
      setLocale: async (locale) => {
        const [[antd, day]] = await Promise.all([
          (locales[locale] ?? locales.en!)(),
          setCurrent(locale),
        ])
        dayjs.locale(day!.default)
        set({ locale, antdLocale: antd!.default })
      },
    }),
    {
      name: 'theme',
      partialize: ({ darkMode, collapsed, locale, name, logo }) => ({
        darkMode,
        collapsed,
        locale,
        name,
        logo,
      }),
    },
  ),
)

const applyDarkClass = ({ darkMode }: ThemeState) =>
  document.documentElement.classList.toggle('dark', darkMode)
applyDarkClass(useThemeStore.getState())
useThemeStore.subscribe(applyDarkClass)
