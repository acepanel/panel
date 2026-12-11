import app from '@/api/panel/app'
import storage from '@/api/panel/backup-storage'
import database from '@/api/panel/database'
import { fetchWebsites } from '@/api/panel/website'

interface Option {
  label: string
  value: string
}

// 数据库类备份按对应应用是否安装提供，任一 slug 已安装即可，MySQL 兼容 MariaDB 和 Percona
export const databaseTypes = [
  { name: 'mysql', label: 'MySQL', slugs: 'mysql,mariadb,percona' },
  { name: 'postgresql', label: 'PostgreSQL', slugs: 'postgresql' },
  { name: 'clickhouse', label: 'ClickHouse', slugs: 'clickhouse' },
  { name: 'redis', label: 'Redis', slugs: 'redis' },
  { name: 'valkey', label: 'Valkey', slugs: 'valkey' },
]

/**
 * 已安装的数据库类备份类型，元素为 databaseTypes 的 name
 */
export function useBackupTypes() {
  const installed = reactive(new Set<string>())
  for (const { name, slugs } of databaseTypes) {
    useRequest(app.isInstalled(slugs)).onSuccess(({ data }) => {
      if (data) installed.add(name)
    })
  }
  return installed
}

/**
 * 备份目标与存储的下拉选项：网站和存储加载一次，数据库按类型调用 loadDatabases 加载
 */
export function useBackupTargets() {
  const websites = ref<Option[]>([])
  fetchWebsites().then((items) => {
    websites.value = items.map((item: any) => ({ label: item.name, value: item.name }))
  })

  const storages = ref<{ label: string; value: number }[]>([])
  useRequest(storage.list(1, 10000)).onSuccess(({ data }: { data: any }) => {
    storages.value = data.items.map((item: any) => ({ label: item.name, value: item.id }))
  })

  // 连续切换类型时只认最后一次请求，先发后到的结果不能覆盖列表或提前结束加载态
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
        // 备份只对本机内置实例生效，其它服务器上的库不列出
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
