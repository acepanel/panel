/** 侧边栏 */
interface Sider {
  width: number
  /** 折叠时的宽度 */
  collapsedWidth: number
  /** 是否折叠 */
  collapsed: boolean
}

/** 头部样式 */
interface Header {
  /** 头部高度 */
  height: number
}

/** 标多页签样式 */
interface Tab {
  /** 是否显示 */
  visible: boolean
}

declare namespace Theme {
  interface Setting {
    isMobile: boolean
    darkMode: boolean
    sider: Sider
    header: Header
    tab: Tab
    /** 语言 */
    locale: string
    /** 名称 */
    name: string
    /** Logo */
    logo: string
  }
}
