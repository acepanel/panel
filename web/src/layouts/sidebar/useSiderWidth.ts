import { theme } from 'antd'

import { usePx } from '@/design/scale'
import { translateTitle } from '@/locales/menu'
import { useThemeStore, useVisibleMenus } from '@/stores'

const context = document.createElement('canvas').getContext('2d')!

function measure(text: string, font: string) {
  context.font = font
  return context.measureText(text).width
}

/** 侧栏宽度取当前语言下最长的菜单文字与面板名称中较宽的一个，左右留白相等 */
export function useSiderWidth() {
  const px = usePx()
  const menus = useVisibleMenus()
  const name = useThemeStore((state) => state.name)
  const { token } = theme.useToken()

  const menu = Math.max(
    ...menus.map(({ title }) =>
      measure(translateTitle(title), `${token.fontSize}px ${token.fontFamily}`),
    ),
  )
  const logo = measure(name, `${token.fontWeightStrong} ${token.fontSizeLG}px ${token.fontFamily}`)

  // 依次为文字左侧的图标占位、右侧留白和 1px 边框
  return Math.min(Math.ceil(Math.max(px(50) + menu, px(64) + logo)) + px(24) + 1, px(240))
}
