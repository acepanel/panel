import app from '@/api/panel/app'
import storage from '@/api/panel/backup-storage'
import database from '@/api/panel/database'
import { fetchWebsites } from '@/api/panel/website'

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

/** 已安装的数据库类备份类型 name 集合 */
export function useBackupTypes() {
  const installed = reactive(new Set<string>())
  for (const { name, slugs } of databaseTypes) {
    useRequest(app.isInstalled(slugs)).onSuccess(({ data }) => {
      if (data) installed.add(name)
    })
  }
  return installed
}

/** 备份目标与存储的下拉选项 */
export function useBackupTargets() {
  const websites = ref<Option[]>([])
  fetchWebsites().then((items) => {
    websites.value = items.map((item: any) => ({ label: item.name, value: item.name }))
  })

  const storages = ref<{ label: string; value: number }[]>([])
  useRequest(storage.list(1, 10000)).onSuccess(({ data }: { data: any }) => {
    storages.value = data.items.map((item: any) => ({ label: item.name, value: item.id }))
  })

  // 连续切换类型时只采用最后一次请求的结果
  const databases = ref<Option[]>([])
  const databasesLoading = ref(false)
  let databasesSeq = 0
  const loadDatabases = (type: string) => {
    const current = ++databasesSeq
    databases.value = []
    databasesLoading.value = true
    useRequest(database.list(1, 10000, type))
      .onSuccess(({ data }: { data: any }) => {
        if (current !== databasesSeq) return
        // 备份只支持本机内置实例
        databases.value = data.items
          .filter((item: any) => item.server === `local_${type}`)
          .map((item: any) => ({ label: item.name, value: item.name }))
      })
      .onComplete(() => {
        if (current === databasesSeq) databasesLoading.value = false
      })
  }

  return { websites, storages, databases, databasesLoading, loadDatabases }
}
