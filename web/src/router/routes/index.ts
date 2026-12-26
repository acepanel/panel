import type { RouteModule } from '@/types/router'

const files = import.meta.glob<RouteModule>('@/views/**/route.ts', {
  eager: true,
  import: 'default',
})

export const pages = Object.values(files).flatMap((module) => module.pages)

/** 侧边栏菜单，未过滤用户隐藏的项 */
export const menus = Object.values(files)
  .flatMap(({ name, menu, pages: [entry] }) =>
    menu && entry ? [{ name, ...menu, path: entry.path, title: entry.title }] : [],
  )
  .sort((a, b) => a.order - b.order)
