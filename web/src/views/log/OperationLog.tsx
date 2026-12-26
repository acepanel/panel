import type { DataTableColumn } from '@/components/system/DataTable'
import { $gettext } from '@/utils/gettext'

import { levelColumn, levelTag, timeColumn, type LogEntry } from './columns'
import LogContent from './LogContent'
import LogTable from './LogTable'

/** 键对应后端 biz.OperationType 常量 */
const typeLabels = (): Record<string, string> => ({
  panel: $gettext('Panel'),
  website: $gettext('Website'),
  database: $gettext('Database'),
  database_user: $gettext('Database User'),
  database_server: $gettext('Database Server'),
  project: $gettext('Project'),
  cert: $gettext('Certificate'),
  file: $gettext('File'),
  app: $gettext('App'),
  cron: $gettext('Cron'),
  backup: $gettext('Backup'),
  container: $gettext('Container'),
  firewall: $gettext('Firewall'),
  safe: $gettext('Security'),
  ssh: $gettext('SSH'),
  setting: $gettext('Setting'),
  monitor: $gettext('Monitor'),
  webhook: $gettext('Webhook'),
  user: $gettext('User'),
  environment: $gettext('Environment'),
  toolbox: $gettext('Toolbox'),
  system: $gettext('System'),
})

export default function OperationLog() {
  const labels = typeLabels()

  const typeOf = ({ type }: LogEntry) => (type ? labels[type] || type : '-')
  const operatorOf = ({ operator_id, operator_name }: LogEntry) =>
    operator_id ? operator_name || `#${operator_id}` : $gettext('System')
  const contentOf = ({ msg, extra }: LogEntry) => <LogContent msg={msg} fields={extra} />

  const columns: DataTableColumn<LogEntry>[] = [
    timeColumn(),
    levelColumn(),
    { title: $gettext('Type'), key: 'type', width: 140, render: (_, row) => typeOf(row) },
    { title: $gettext('Content'), key: 'msg', minWidth: 240, render: (_, row) => contentOf(row) },
    {
      title: $gettext('Operator'),
      key: 'operator_name',
      width: 120,
      ellipsis: true,
      render: (_, row) => operatorOf(row),
    },
  ]

  return (
    <LogTable
      type="app"
      types={labels}
      columns={columns}
      compact={(row) => ({
        status: (
          <>
            {levelTag(row.level)}
            <span className="truncate">{`${typeOf(row)} · ${operatorOf(row)}`}</span>
          </>
        ),
        content: contentOf(row),
      })}
    />
  )
}
