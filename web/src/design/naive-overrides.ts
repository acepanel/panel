import type { GlobalThemeOverrides } from 'naive-ui'

import { breakpoint, darkSemantic, lightSemantic, typography, type SemanticPalette } from './tokens'

const buildOverrides = (sem: SemanticPalette): GlobalThemeOverrides => ({
  common: {
    fontFamily: typography.fontFamily.base,
    fontFamilyMono: typography.fontFamily.mono,
    primaryColor: sem.brand,
    primaryColorHover: sem.brandHover,
    primaryColorPressed: sem.brandPressed,
    primaryColorSuppl: sem.brandHover,
  },
})

export const lightThemeOverrides = buildOverrides(lightSemantic)
export const darkThemeOverrides = buildOverrides(darkSemantic)

// 手机端内边距，preset="card" 的弹窗同样生效
export const mobileThemeOverrides: GlobalThemeOverrides = {
  Card: {
    paddingSmall: '8px 12px',
    paddingMedium: '12px 16px',
    paddingLarge: '12px 16px',
    paddingHuge: '16px',
  },
  Dialog: {
    padding: '16px',
    // 关闭按钮绝对定位，右边距须随 padding 收窄
    closeMargin: '20px 14px 0 0',
  },
}

const px = (value: string) => Number.parseInt(value)
export const naiveBreakpoints = {
  xs: 0,
  s: px(breakpoint.sm),
  m: px(breakpoint.md),
  l: px(breakpoint.lg),
  xl: px(breakpoint.xl),
  xxl: px(breakpoint['2xl']),
}
