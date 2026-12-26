import { useQueries, useQuery } from '@tanstack/react-query'

import app from '@/api/panel/app'
import storage from '@/api/panel/backup-storage'
import database from '@/api/panel/database'
import { fetchWebsites } from '@/api/panel/website'

import { storageListKey } from '../backups'

interface Option {
  label: string
  value: string
}

// slugs 中任一应用已安装即提供该备份类型
export const databaseTypes = [
  { name: 'mysql', label: 'MySQL', slugs: 'mysql,mariadb,percona' },
  { name: 'postgresql', label: 'PostgreSQL', slugs: 'postgresql' },
  { name: 'clickhouse', label: 'ClickHouse', slugs: 'clickhouse' },
  { name: 'redis', label: 'Redis', slugs: 'redis' },
  { name: 'valkey', label: 'Valkey', slugs: 'valkey' },
]

// 按库备份的类型，其余为整实例备份，没有库名
export const namedDatabaseTypes = ['mysql', 'postgresql', 'clickhouse']

/** 已安装的数据库类备份类型 name 集合 */
export function useBackupTypes(): Set<string> {
  return useQueries({
    queries: databaseTypes.map(({ slugs }) => ({
      queryKey: ['app', 'isInstalled', slugs],
      queryFn: () => app.isInstalled(slugs),
    })),
    combine: (results) =>
      new Set(databaseTypes.filter((_, i) => results[i]?.data).map(({ name }) => name)),
  })
}

/** 存储的下拉选项，本地存储的编号为 0 */
export function useBackupStorages(): { label: string; value: number }[] {
  const { data } = useQuery({
    queryKey: [...storageListKey, 1, 10000],
    queryFn: () => storage.list(1, 10000),
    select: (data): { label: string; value: number }[] =>
      data.items.map((item: any) => ({ label: item.name, value: item.id })),
  })
  return data ?? []
}

/** 备份目标与存储的下拉选项 */
export function useBackupTargets(type: string) {
  const storages = useBackupStorages()
  const websites = useQuery({
    queryKey: ['website', 'fetchWebsites'],
    queryFn: () => fetchWebsites(),
    select: (items): Option[] => items.map((item) => ({ label: item.name, value: item.name })),
  })
  const databases = useQuery({
    queryKey: ['database', 'list', 1, 10000, type],
    queryFn: () => database.list(1, 10000, type),
    // 备份只支持本机内置实例
    select: (data): Option[] =>
      data.items
        .filter((item: any) => item.server === `local_${type}`)
        .map((item: any) => ({ label: item.name, value: item.name })),
    enabled: namedDatabaseTypes.includes(type),
  })

  return {
    websites: websites.data ?? [],
    storages,
    databases: databases.data ?? [],
    databasesLoading: databases.isFetching,
  }
}
