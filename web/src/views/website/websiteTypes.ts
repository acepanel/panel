import { $gettext } from '@/utils/gettext'

export const websiteTypes = () => [
  { label: $gettext('Reverse Proxy'), value: 'proxy' },
  { label: $gettext('PHP'), value: 'php' },
  { label: $gettext('Pure Static'), value: 'static' },
]

/** 网站默认的数据库名，MySQL 用户名不超过 32 位 */
export const toDatabaseName = (name: string) => name.replace(/[.-]/g, '_').slice(0, 32)

/** 网站的同名数据库，删除网站时后端按这些名称删除 */
export const databaseNames = (name: string) => [...new Set([name, toDatabaseName(name)])]
