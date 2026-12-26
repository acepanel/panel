import app from '@/api/panel/app'
import environment from '@/api/panel/environment'
import { $gettext } from '@/utils/gettext'

import type { App, Channel, Environment } from './types'

/** 应用与运行环境共用的列表项 */
export interface Item {
  key: string
  type: 'app' | 'environment'
  icon: string
  name: string
  description: string
  categories: string[]
  /** 管理页地址 */
  path: string
  installed: boolean
  installedVersion: string
  latestVersion: string
  updatable: boolean
  updateContent: string
  uninstallContent: string
  /** 卸载前另需提醒的后果 */
  uninstallWarning?: string
  status?: string
  show?: boolean
  /** 运行环境没有渠道 */
  channels: Channel[]
  /** 自定义编译参数的目录名，不支持时为空 */
  customSlug?: string
  install: (channel: string | null) => Promise<unknown>
  update: () => Promise<unknown>
  uninstall: () => Promise<unknown>
}

/** 运行环境在分类筛选里的取值 */
export const ENVIRONMENT_CATEGORY = 'environment'

export function fromApp(row: App): Item {
  const { slug, name } = row
  // 稳定版排在最前，作为缺省渠道
  const channels = (row.channels ?? []).toSorted(
    (a, b) => Number(b.slug === 'stable') - Number(a.slug === 'stable'),
  )
  const current = channels.find((item) => item.slug === row.installed_channel) ?? channels[0]
  const latestVersion = current?.version ?? ''

  return {
    key: `app:${slug}`,
    type: 'app',
    icon: slug,
    name,
    description: row.description,
    categories: row.categories ?? [],
    path: `/apps/${slug}`,
    installed: row.installed,
    installedVersion: row.installed_version,
    latestVersion,
    updatable: row.update_exist,
    updateContent: $gettext(
      'Updating app %{ app } to %{ version } may reset related configurations to default state, are you sure to continue?',
      { app: name, version: latestVersion },
    ),
    uninstallContent: $gettext('Are you sure to uninstall app %{ app }?', { app: name }),
    uninstallWarning: row.categories?.includes('webserver')
      ? $gettext(
          'Reinstalling/Switching to a different web server will reset the configuration of all websites, are you sure to continue?',
        )
      : undefined,
    // 挂载工具等应用没有运行状态
    status: row.status,
    show: row.show,
    channels,
    customSlug: row.custom_supported ? slug : undefined,
    install: (channel) => app.install(slug, channel),
    update: () => app.update(slug),
    uninstall: () => app.uninstall(slug),
  }
}

export function fromEnvironment(row: Environment): Item {
  const { type, slug, name } = row

  return {
    // 不同类型的环境 slug 可能相同
    key: `environment:${type}:${slug}`,
    type: 'environment',
    icon: type,
    name,
    description: row.description,
    categories: [ENVIRONMENT_CATEGORY],
    path: `/environment/${type}/${slug}`,
    installed: row.installed,
    installedVersion: row.installed_version,
    latestVersion: row.version,
    updatable: row.has_update,
    updateContent: $gettext('Are you sure to update environment %{ environment }?', {
      environment: name,
    }),
    uninstallContent: $gettext('Are you sure to uninstall environment %{ environment }?', {
      environment: name,
    }),
    channels: [],
    // 与安装脚本约定的目录名为 type+slug
    customSlug: row.custom_supported ? type + slug : undefined,
    install: () => environment.install(type, slug),
    update: () => environment.update(type, slug),
    uninstall: () => environment.uninstall(type, slug),
  }
}
