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
  },
  postgresql: {
    ...none,
    label: 'PostgreSQL',
    port: 5432,
    databases: true,
    access: 'grant',
    encoding: true,
    comment: true,
  },
  clickhouse: { ...none, label: 'ClickHouse', port: 8123, databases: true, access: 'grant' },
  mongodb: { ...none, label: 'MongoDB', port: 27017, databases: true },
  sqlite: { ...none, label: 'SQLite', file: true, databases: true },
  elasticsearch: { ...none, label: 'Elasticsearch', port: 9200 },
  redis: { ...none, label: 'Redis', port: 6379 },
}

export const DATABASE_TYPES = Object.keys(features)

// 取数据库类型的能力，未知类型全部降级
export function databaseFeatures(type: string): DatabaseFeatures {
  return features[type] ?? none
}
