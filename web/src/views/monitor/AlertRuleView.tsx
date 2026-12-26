import { PlusOutlined } from '@ant-design/icons'
import { Button, Typography } from 'antd'
import { useState } from 'react'

import alert from '@/api/panel/alert'
import AppSwitch from '@/components/system/AppSwitch'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import StackedCell from '@/components/system/StackedCell'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import AlertRuleModal from './AlertRuleModal'
import { channelLabel } from './ChannelSelect'
import { useChannels } from './hooks/useChannels'
import { conditionText } from './metrics'
import { fromRule } from './models'

const listKey = ['alert', 'rules']

export default function AlertRuleView() {
  const [modalOpen, setModalOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<any>()

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: listKey,
    queryFn: (page, pageSize) => muteAlert(() => alert.rules(page, pageSize)),
  })
  const channels = useChannels()
  const refreshAll = () => Promise.all([refresh(), channels.refetch()])

  const openModal = (rule?: any) => {
    setEditingRule(rule)
    setModalOpen(true)
  }

  const handleEnabled = async (rule: any, enabled: boolean) => {
    await alert.updateRule(rule.id, { ...fromRule(rule), enabled })
    await queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Saved successfully'))
  }

  const handleDelete = async (id: number) => {
    await alert.deleteRule(id)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const renderChannels = (ids: number[] | null) => {
    if (!ids?.length) {
      return <Typography.Text type="secondary">{$gettext('Record only')}</Typography.Text>
    }
    if (!channels.data) return channels.error && '-'
    return channels.data
      .filter(({ id }) => ids.includes(id))
      .map(channelLabel)
      .join(', ')
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: 180,
      resizable: true,
      ellipsis: true,
      render: (_, row) => <a onClick={() => openModal(row)}>{row.name}</a>,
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
      title: $gettext('Condition'),
      key: 'condition',
      minWidth: 400,
      resizable: true,
      render: (_, row) => (
        <StackedCell
          note={[
            `${$gettext('Trigger After')} ${row.duration} ${$gettext('consecutive checks')}`,
            `${$gettext('Silence Period')} ${row.silence} ${$gettext('minutes')}`,
          ].join(' · ')}
        >
          {conditionText(row)}
        </StackedCell>
      ),
    },
    {
      title: $gettext('Notify Channels'),
      key: 'channels',
      minWidth: 180,
      resizable: true,
      ellipsis: true,
      render: (_, row) => renderChannels(row.channels),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 130,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => openModal(row) },
            deleteAction({ name: row.name, onClick: () => handleDelete(row.id) }),
          ]}
        />
      ),
    },
  ]

  const addButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => openModal()}>
      {$gettext('Add Rule')}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refreshAll} />}>
        {addButton}
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refreshAll} />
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
      <AlertRuleModal open={modalOpen} onOpenChange={setModalOpen} rule={editingRule} />
    </>
  )
}
