import migration, {
  type MigrationResource,
  type MigrationSource,
} from '@/api/panel/toolbox-migration'
import { $gettext } from '@/utils/gettext'

export interface Target {
  path?: string
  user?: string
}

/** 选择资源这一步的全部内容 */
export interface Plan {
  source: MigrationSource
  items: MigrationResource[]
  selected: string[]
  targets: Record<string, Target>
  skip_blocked: boolean
  stop_source: boolean
}

export const typeLabels = (): Record<string, string> => ({
  website: $gettext('Website'),
  database: $gettext('Database'),
  database_user: $gettext('Database User'),
  project: $gettext('Project'),
})

export const loadItems = async (): Promise<MigrationResource[]> => {
  const { items } = await migration.items()
  // 空列表返回的是 null
  return items ?? []
}

/** 连同依赖的全部键，依赖不在列表里时也算在内 */
export const withDependencies = (items: MigrationResource[], key: string): string[] => [
  key,
  ...(items.find((item) => item.key === key)?.depends_on ?? []).flatMap((dependency) =>
    withDependencies(items, dependency),
  ),
]

/** 自身和依赖都没有受阻 */
const isMovable = (items: MigrationResource[], key: string) =>
  withDependencies(items, key).every((dependency) => {
    const item = items.find((candidate) => candidate.key === dependency)
    return !!item && !item.blockers?.length
  })

export const movableKeys = (items: MigrationResource[]) =>
  items.map(({ key }) => key).filter((key) => isMovable(items, key))
