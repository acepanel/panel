import { theme, type ThemeConfig } from 'antd'

import { useScale } from './scale'

type Algorithm = Extract<ThemeConfig['algorithm'], (...args: never[]) => unknown>

/** 尺寸在缺省值上等比放大，改 fontSize 等种子值会按另一套公式推导，比例会走样 */
const enlarge =
  (px: (value: number) => number): Algorithm =>
  (_seed, map) => {
    const token = Object.fromEntries(
      Object.entries(map!).map(([key, value]) => [
        key,
        typeof value === 'number' &&
        /^(font|size(?!Step|Unit)|controlHeight|borderRadius)/.test(key)
          ? px(value)
          : value,
      ]),
    ) as NonNullable<typeof map>
    return { ...token, lineHeight: px(22) / px(14) }
  }

const buildTheme = (dark: boolean, scale: number): ThemeConfig => {
  const px = (value: number) => Math.round(value * scale)
  const brand = dark ? '#36ad6a' : '#18a058'
  // 算法派生的浅底发灰，深底上的文字对比度不足
  const brandBg = dark ? '#1a2f30' : '#e8f7ee'
  return {
    // 嵌套使用时不混入外层的 token
    inherit: false,
    algorithm: [dark ? theme.darkAlgorithm : theme.defaultAlgorithm, enlarge(px)],
    token: {
      controlPaddingHorizontal: px(12),
      controlPaddingHorizontalSM: px(8),
      colorPrimary: brand,
      colorLink: brand,
      colorSuccess: brand,
      green: brand,
      fontFamily: "'Inter', system-ui, 'PingFang SC', 'Microsoft YaHei', sans-serif",
      fontFamilyCode: "'JetBrains Mono Variable', 'Consolas', 'Monaco', monospace",
      ...(dark && {
        // 算法派生的悬停色比常态更暗，深底上看不清
        colorLinkHover: '#7dd3a3',
        colorBgLayout: '#0b0f17',
        colorBgContainer: '#151b27',
        colorBgElevated: '#1c2433',
        colorBorder: '#374151',
        colorBorderSecondary: '#2a3447',
        // 弹层底色与卡片接近，缺省阴影在深底上看不见，用描边分出边界
        boxShadowSecondary: '0 0 0 1px #374151, 0 6px 16px rgb(0 0 0 / 0.45)',
      }),
      colorPrimaryBg: brandBg,
      colorPrimaryBgHover: dark ? '#1c3b36' : '#d1f0dd',
      colorSuccessBg: brandBg,
      green1: brandBg,
      'green-1': brandBg,
    },
    components: {
      Progress: { defaultColor: brand, circleTextFontSize: `${px(24)}px` },
      Layout: { headerHeight: px(56) },
      Card: { headerHeight: px(48), headerPadding: px(16), bodyPadding: px(16) },
      Menu: {
        iconSize: px(16),
        itemHeight: px(36),
        itemMarginBlock: px(2),
        // 与内缩合起来同标志左侧对齐
        itemMarginInline: px(8),
        itemPaddingInline: px(12),
        collapsedWidth: px(56),
        // 未选中的弱化一级，突出当前项
        itemColor: dark ? 'rgba(255,255,255,.65)' : 'rgba(0,0,0,.65)',
      },
      Table: { cellPaddingBlock: px(10) },
      // 与卡片的边框同色
      Collapse: { colorBorder: dark ? '#2a3447' : '#f0f0f0' },
      Statistic: { contentFontSize: px(20) },
      // 页面顶层标签与正文同字号，不压过顶栏
      Tabs: {
        titleFontSizeLG: px(14),
        horizontalItemPaddingLG: `${px(14)}px 0`,
        horizontalItemGutter: px(32),
      },
      // 说明性提示不抢眼，彩色留给警告和错误
      Alert: {
        colorInfo: dark ? 'rgba(255,255,255,.45)' : 'rgba(0,0,0,.45)',
        colorInfoBg: dark ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.02)',
        colorInfoBorder: 'transparent',
      },
    },
  }
}

const themes = new Map<string, ThemeConfig>()

/** 返回值引用稳定 */
export function useAntdTheme(dark: boolean) {
  const scale = useScale()
  const key = `${dark}-${scale}`
  if (!themes.has(key)) themes.set(key, buildTheme(dark, scale))
  return themes.get(key)!
}
