import { $gettext } from '@/utils/gettext'

// 数据库页按服务器类型差异化展示的能力，新增类型时在此补一行
export interface DatabaseFeatures {
  label: string // 显示名
  port: number // 默认端口
  file: boolean // 以文件路径登记，没有主机、端口和账号
  databases: boolean // 有库列表，可建库删库
  access: '' | 'grant' | 'owner' // 账号怎么用库：授权、属主，空为不管理账号
  host: boolean // 账号身份带 host
  encoding: boolean // 库列表显示编码
  comment: boolean // 库可写注释
  hint?: () => string // 用户表单里的说明
}

const none: DatabaseFeatures = {
  label: '',
  port: 0,
  file: false,
  databases: false,
  access: '',
  host: false,
  encoding: false,
  comment: false,
}

// 面板授权的含义：只管整库完全访问，从这里去掉一个库会连带收回该库上的其它库级权限
const grantHint = () =>
  $gettext(
    'Privileges here are full access to whole databases granted by the panel. Privileges granted in other ways are listed under Others and are not managed by the panel. Removing a database here revokes all database-level privileges of this user on it.',
  )

// 键的顺序即标签页顺序
const features: Record<string, DatabaseFeatures> = {
  mysql: {
    ...none,
    label: 'MySQL',
    port: 3306,
    databases: true,
    access: 'grant',
    host: true,
    encoding: true,
    hint: grantHint,
  },
  postgresql: {
    ...none,
    label: 'PostgreSQL',
    port: 5432,
    databases: true,
    access: 'owner',
    encoding: true,
    comment: true,
    hint: () =>
      $gettext(
        'PostgreSQL has no full access to a whole database; a database is used by its owner. Set the owner when creating a database, or change it in the database list. Every user can connect to any database, whether it owns one or not.',
      ),
  },
  clickhouse: {
    ...none,
    label: 'ClickHouse',
    port: 8123,
    databases: true,
    access: 'grant',
    hint: grantHint,
  },
  mongodb: {
    ...none,
    label: 'MongoDB',
    port: 27017,
    databases: true,
    access: 'grant',
    hint: () =>
      $gettext(
        'Users are created in the admin database and get the dbOwner role on each database listed here, so connect with authSource=admin. Other roles are listed under Others and are not affected by adding or removing databases here.',
      ),
  },
  sqlite: { ...none, label: 'SQLite', file: true },
  elasticsearch: { ...none, label: 'Elasticsearch', port: 9200 },
  redis: { ...none, label: 'Redis', port: 6379 },
}

export const DATABASE_TYPES = Object.keys(features)

// 取数据库类型的能力，未知类型全部降级
export function databaseFeatures(type: string): DatabaseFeatures {
  return features[type] ?? none
}
