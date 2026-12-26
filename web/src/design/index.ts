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

/** 与 styles/theme.css 的取值一致 */
const palettes = {
  light: {
    text: ['#1a201d', '#515b56', '#66716b', '#a5ada9'],
    placeholder: '#6f7974',
    layout: '#f5f6f6',
    card: '#ffffff',
    popup: '#ffffff',
    hover: '#f3f5f4',
    header: '#f9faf9',
    border: '#d3d8d5',
    line: '#e4e7e5',
    // 依次为常态、悬停、按下
    primary: ['#0f7b48', '#0c673c', '#0a5532'],
    brand: '#0f7b48',
    brandHover: '#0c673c',
    selected: '#e8f4ed',
    selectedHover: '#d9ecdf',
    selectedText: '#0d6a3e',
    track: '#e6eae8',
    // 依次为色块、文字、浅底
    success: ['#16a05a', '#11693c', '#e7f5ed'],
    warning: ['#e08a00', '#985200', '#fff4e0'],
    error: ['#d92d20', '#b42318', '#fdeceb'],
    info: '#2b6cb8',
    tooltip: '#1a201d',
  },
  dark: {
    text: ['#e8ecea', '#abb5b0', '#8a9690', '#56605b'],
    placeholder: '#7d8983',
    layout: '#121513',
    card: '#191d1b',
    popup: '#202523',
    hover: '#222725',
    header: '#1f2422',
    border: '#3a423e',
    line: '#2b312e',
    primary: ['#17824e', '#198650', '#136c41'],
    brand: '#2ba56c',
    brandHover: '#4cc38a',
    selected: '#182c22',
    selectedHover: '#1f382b',
    selectedText: '#7fd9a8',
    track: '#2b312e',
    success: ['#2fb872', '#63d197', '#17301f'],
    warning: ['#eda02c', '#f3b85b', '#352813'],
    error: ['#ee5a50', '#ff8f87', '#3a1c1b'],
    info: '#5b9be8',
    tooltip: '#333a37',
  },
}

/** 写回种子色，深色算法会改动它们 */
const exact =
  (c: (typeof palettes)['light']): Algorithm =>
  (_seed, map) => ({
    ...map!,
    colorPrimary: c.primary[0]!,
    colorLink: c.brand,
    colorInfo: c.info,
    colorSuccess: c.success[0]!,
    colorWarning: c.warning[0]!,
    colorError: c.error[0]!,
  })

/** 标签的预设色，与状态色一致 */
const tagColors = (name: string, [solid, text, bg]: string[]) => ({
  [name]: solid,
  [`${name}1`]: bg,
  [`${name}-1`]: bg,
  [`${name}3`]: bg,
  [`${name}-3`]: bg,
  [`${name}6`]: text,
  [`${name}-6`]: text,
  [`${name}7`]: text,
  [`${name}-7`]: text,
})

const buildTheme = (dark: boolean, scale: number): ThemeConfig => {
  const px = (value: number) => Math.round(value * scale)
  const c = dark ? palettes.dark : palettes.light
  const [text, textSecondary, textTertiary, textDisabled] = c.text

  return {
    // 嵌套使用时不混入外层的 token
    inherit: false,
    algorithm: [dark ? theme.darkAlgorithm : theme.defaultAlgorithm, enlarge(px), exact(c)],
    token: {
      controlPaddingHorizontal: px(12),
      controlPaddingHorizontalSM: px(8),
      fontFamily: "system-ui, 'PingFang SC', 'Microsoft YaHei', sans-serif",
      fontFamilyCode: "'JetBrains Mono Variable', 'Consolas', 'Monaco', monospace",
      colorPrimary: c.primary[0],
      colorPrimaryHover: c.primary[1],
      colorPrimaryActive: c.primary[2],
      colorPrimaryBg: c.selected,
      colorPrimaryBgHover: c.selectedHover,
      colorPrimaryText: c.brand,
      colorPrimaryTextHover: c.brandHover,
      colorLink: c.brand,
      colorLinkHover: c.brandHover,
      colorLinkActive: c.brandHover,
      colorInfo: c.info,
      colorSuccess: c.success[0],
      colorSuccessBg: c.success[2],
      colorWarning: c.warning[0],
      colorWarningBg: c.warning[2],
      colorError: c.error[0],
      colorErrorBg: c.error[2],
      ...tagColors('green', c.success),
      ...tagColors('orange', c.warning),
      ...tagColors('red', c.error),
      colorText: text,
      colorTextSecondary: textSecondary,
      colorTextTertiary: textTertiary,
      colorTextQuaternary: textDisabled,
      colorTextPlaceholder: c.placeholder,
      colorTextDescription: textSecondary,
      colorBgLayout: c.layout,
      colorBgContainer: c.card,
      colorBgElevated: c.popup,
      colorBgSpotlight: c.tooltip,
      colorFillAlter: c.header,
      colorBorder: c.border,
      colorBorderSecondary: c.line,
      colorSplit: c.line,
      controlItemBgHover: c.hover,
      controlItemBgActive: c.selected,
      controlItemBgActiveHover: c.selectedHover,
      // 弹层底色与卡片接近，缺省阴影在深底上看不见，用描边分出边界
      boxShadowSecondary: dark
        ? `0 0 0 1px ${c.border}, 0 6px 16px rgb(0 0 0 / 0.45)`
        : `0 0 0 1px ${c.line}, 0 8px 24px rgb(0 0 0 / 0.1)`,
    },
    components: {
      Button: {
        fontWeight: 500,
        defaultShadow: 'none',
        primaryShadow: 'none',
        dangerShadow: 'none',
        // 深色下的错误色偏亮，白字看不清
        ...(dark && { colorError: '#dc4a41' }),
        defaultHoverBg: c.hover,
        defaultHoverColor: text,
        defaultHoverBorderColor: c.border,
        defaultActiveColor: text,
        defaultActiveBorderColor: c.border,
      },
      Progress: {
        defaultColor: c.brand,
        remainingColor: c.track,
        circleTextFontSize: `${px(16)}px`,
      },
      Layout: { headerHeight: px(56), siderBg: c.card, lightSiderBg: c.card },
      // 无边框卡片的细线
      Card: {
        headerHeight: px(48),
        headerPadding: px(16),
        bodyPadding: px(16),
        boxShadowTertiary: `0 0 0 1px ${c.line}`,
      },
      Menu: {
        iconSize: px(16),
        itemHeight: px(34),
        itemMarginBlock: px(1),
        // 与内缩合起来同标志居中对齐
        itemMarginInline: px(8),
        itemBorderRadius: px(6),
        collapsedWidth: px(56),
        // 未选中的弱化一级，突出当前项
        itemColor: textSecondary,
        itemHoverBg: c.hover,
        itemSelectedColor: c.selectedText,
      },
      Table: {
        cellPaddingBlock: px(10),
        headerColor: textSecondary,
        headerSplitColor: 'transparent',
        fontWeightStrong: 500,
        rowHoverBg: c.hover,
        // 排序列不加底色
        headerSortActiveBg: c.header,
        fixedHeaderSortActiveBg: c.header,
        headerSortHoverBg: c.hover,
        bodySortBg: c.card,
      },
      Tag: {
        colorSuccess: c.success[1],
        colorWarning: c.warning[1],
        colorError: c.error[1],
      },
      Collapse: { colorBorder: c.line, headerBg: c.card },
      Statistic: { contentFontSize: px(20) },
      // 页面顶层标签与正文同字号，不压过顶栏
      Tabs: {
        titleFontSizeLG: px(14),
        horizontalItemPaddingLG: `${px(14)}px 0`,
        horizontalItemGutter: px(32),
        itemSelectedColor: c.brand,
        itemHoverColor: c.brandHover,
        inkBarColor: c.brand,
        cardHeight: px(32),
        cardGutter: px(6),
        marginSM: px(6),
        // “更多”菜单与其它弹层同色
        colorBgContainer: c.popup,
      },
      Pagination: { colorPrimary: c.brand, colorPrimaryHover: c.brandHover },
      Segmented: {
        trackBg: c.hover,
        itemSelectedBg: dark ? c.border : c.card,
        itemColor: textSecondary,
        itemSelectedColor: text,
      },
      Radio: {
        buttonCheckedBg: c.selected,
        buttonColor: textSecondary,
        colorPrimary: c.brandHover,
        colorPrimaryHover: c.brandHover,
        colorPrimaryActive: c.brandHover,
      },
      // 说明性提示不抢眼，彩色留给警告和错误
      Alert: { colorInfo: textTertiary, colorInfoBg: c.hover, colorInfoBorder: 'transparent' },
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
