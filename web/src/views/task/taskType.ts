import { $gettext } from '@/utils/gettext'

/** 任务做什么，列表与自动生成的任务名共用 */
export function taskTypeLabel(type: string, subType: string): string {
  switch (type) {
    case 'shell':
      return $gettext('Run Script')
    case 'backup': {
      const labels: Record<string, string> = {
        website: $gettext('Backup Website'),
        mysql: $gettext('Backup MySQL'),
        postgresql: $gettext('Backup PostgreSQL'),
        clickhouse: $gettext('Backup ClickHouse'),
        redis: $gettext('Backup Redis'),
        valkey: $gettext('Backup Valkey'),
        path: $gettext('Backup Directory'),
      }
      return labels[subType] ?? $gettext('Backup')
    }
    case 'cutoff': {
      const labels: Record<string, string> = {
        website: $gettext('Log Rotation - Website'),
        container: $gettext('Log Rotation - Container'),
      }
      return labels[subType] ?? $gettext('Log Rotation')
    }
    case 'url':
      return $gettext('Access URL')
    case 'synctime':
      return $gettext('Sync Time')
    default:
      return type
  }
}
