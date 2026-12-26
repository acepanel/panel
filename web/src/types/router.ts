import type { ComponentType } from 'react'

import type { IconType } from './icon'

export interface PageRoute {
  path: string
  /** 英文原文，经 translateTitle 翻译后显示 */
  title: string
  component: () => Promise<{ default: ComponentType }>
  /** 打开时标签页默认固定 */
  keepAlive?: boolean
  /** 运行环境页共用组件时区分类型 */
  runtime?: string
}

export interface RouteModule {
  /** 设置中的隐藏菜单按此名保存 */
  name: string
  /** 侧边栏入口，指向 pages 的第一项，缺省则不显示。相邻的 group 之间留出间隔，setting 固定在底部 */
  menu?: {
    icon: IconType
    group: 'overview' | 'service' | 'observe' | 'system' | 'setting'
    order: number
  }
  pages: PageRoute[]
}
