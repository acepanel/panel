import { PlusOutlined } from '@ant-design/icons'
import { Button } from 'antd'

import tamper from '@/api/panel/tamper'
import AppSwitch from '@/components/system/AppSwitch'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { openInFiles } from '@/utils/navigation'
import { queryClient } from '@/utils/query'

import { fromRule, type Rule } from './RuleModal'

export default function RulePane({ onEdit }: { onEdit: (rule?: Rule) => void }) {
  const { items, loading, error, pagination, refresh } = usePagedTable<Rule>({
    queryKey: ['tamper', 'rules'],
    queryFn: (page, pageSize) => muteAlert(() => tamper.rules(page, pageSize)),
    pageSizes: [20, 50, 100],
  })

  const handleEnabled = async (rule: Rule, enabled: boolean) => {
    await tamper.updateRule(rule.id, { ...fromRule(rule), enabled })
    await queryClient.invalidateQueries({ queryKey: ['tamper'] })
    message.success($gettext('Saved successfully'))
  }

  const handleDelete = async (id: number) => {
    await tamper.deleteRule(id)
    void queryClient.invalidateQueries({ queryKey: ['tamper'] })
    message.success($gettext('Deleted successfully'))
  }

  const addButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => onEdit()}>
      {$gettext('Add Rule')}
    </Button>
  )

  const columns: DataTableColumn<Rule>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      width: 140,
      ellipsis: true,
      render: (_, row) => <a onClick={() => onEdit(row)}>{row.name}</a>,
    },
    {
      title: $gettext('Enabled'),
      key: 'enabled',
      width: 110,
      render: (_, row) => (
        <AppSwitch
          size="small"
          value={row.enabled}
          onChange={(enabled) => handleEnabled(row, enabled)}
        />
      ),
    },
    {
      title: $gettext('Protected Directory'),
      key: 'path',
      minWidth: 240,
      ellipsis: true,
      render: (_, row) => <a onClick={() => openInFiles(row.path)}>{row.path}</a>,
    },
    {
      title: $gettext('Extensions'),
      key: 'exts',
      minWidth: 160,
      ellipsis: true,
      render: (_, row) => row.exts?.join(', ') || $gettext('All files'),
    },
    {
      title: $gettext('Exclude Paths'),
      key: 'excludes',
      minWidth: 200,
      ellipsis: true,
      render: (_, row) => row.excludes?.join(', ') || '-',
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 150,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => onEdit(row) },
            deleteAction({ name: row.path, onClick: () => handleDelete(row.id) }),
          ]}
        />
      ),
    },
  ]

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        {addButton}
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable
          rowKey="id"
          striped
          loading={loading}
          columns={columns}
          dataSource={items}
          pagination={pagination}
          emptyAction={addButton}
        />
      )}
    </>
  )
}
