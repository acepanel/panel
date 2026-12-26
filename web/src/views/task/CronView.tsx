import { PlusOutlined } from '@ant-design/icons'
import { Button, Flex, Tooltip, Typography } from 'antd'
import { useState } from 'react'

import cron from '@/api/panel/cron'
import CronPreview from '@/components/common/CronPreview'
import PtyTerminalModal from '@/components/common/PtyTerminalModal'
import RealtimeLogModal from '@/components/common/RealtimeLogModal'
import AppSwitch from '@/components/system/AppSwitch'
import BulkDeleteButton from '@/components/system/BulkDeleteButton'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { useBulkDelete } from '@/hooks/useBulkDelete'
import { usePagedTable } from '@/hooks/usePagedTable'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import { useBackupStorages } from '@/views/backup/hooks/useBackupSources'

import CreateModal from './CreateModal'
import { taskTypeLabel } from './taskType'

const listKey = ['cron', 'list']

export default function CronView() {
  const [formOpen, setFormOpen] = useState(false)
  const [editItem, setEditItem] = useState<{ id: number; name: string }>()
  const [logOpen, setLogOpen] = useState(false)
  const [logTask, setLogTask] = useState({ name: '', path: '' })
  const [runOpen, setRunOpen] = useState(false)
  const [runTask, setRunTask] = useState({ name: '', command: '' })

  const storages = useBackupStorages()
  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: listKey,
    queryFn: (page, pageSize) => muteAlert(() => cron.list(page, pageSize)),
  })
  const { count, unselect, rowSelection, bulkDelete } = useBulkDelete<number>({
    remove: (id) => cron.delete(id),
    queryKey: listKey,
  })

  const openForm = (item?: { id: number; name: string }) => {
    setEditItem(item)
    setFormOpen(true)
  }

  const handleLog = (row: any) => {
    setLogTask({ name: row.name, path: row.log })
    setLogOpen(true)
  }

  const handleStatus = async (id: number, status: boolean) => {
    await cron.status(id, status)
    await queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Saved successfully'))
  }

  const handleRun = async (row: any) => {
    const { shell } = await cron.get(row.id)
    setRunTask({ name: row.name, command: `bash '${shell}'` })
    setRunOpen(true)
  }

  const handleDelete = async (id: number) => {
    await cron.delete(id)
    unselect(id)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Task Name'),
      key: 'name',
      minWidth: 190,
      resizable: true,
      ellipsis: true,
      render: (_, { id, name }) => <a onClick={() => openForm({ id, name })}>{name}</a>,
    },
    {
      title: $gettext('Enabled'),
      key: 'status',
      width: 90,
      render: (_, row) => (
        <AppSwitch
          size="small"
          value={row.status}
          onChange={(status) => handleStatus(row.id, status)}
        />
      ),
    },
    {
      title: $gettext('Content'),
      key: 'type',
      minWidth: 285,
      resizable: true,
      render: (_, { type, config }) => (
        <TaskContent
          type={type}
          config={config}
          storage={storages.find(({ value }) => value === config.storage)?.label}
        />
      ),
    },
    {
      title: $gettext('Task Schedule'),
      key: 'time',
      width: 264,
      resizable: true,
      render: (_, row) => <CronPreview cron={row.time} />,
    },
    {
      title: $gettext('Update Date'),
      key: 'updated_at',
      width: 118,
      render: (_, row) => (
        <Tooltip title={formatDateTime(row.updated_at)}>
          {formatDateTime(row.updated_at, 'YYYY-MM-DD')}
        </Tooltip>
      ),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 180,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'run', label: $gettext('Run'), onClick: () => handleRun(row) },
            { key: 'log', label: $gettext('Logs'), onClick: () => handleLog(row) },
            { key: 'edit', label: $gettext('Edit'), onClick: () => openForm(row) },
            deleteAction({ name: row.name, onClick: () => handleDelete(row.id) }),
          ]}
        />
      ),
    },
  ]

  const createButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm()}>
      {$gettext('Create Scheduled Task')}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        {createButton}
        <BulkDeleteButton count={count} onConfirm={bulkDelete} />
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
          rowSelection={rowSelection}
          pagination={pagination}
          emptyAction={createButton}
        />
      )}
      <CreateModal open={formOpen} onOpenChange={setFormOpen} editItem={editItem} />
      <RealtimeLogModal {...logTask} open={logOpen} onOpenChange={setLogOpen} clearable />
      <PtyTerminalModal
        open={runOpen}
        onOpenChange={setRunOpen}
        title={$gettext('Run Task - %{ name }', { name: runTask.name })}
        command={runTask.command}
      />
    </>
  )
}

interface TaskContentProps {
  type: string
  config: any
  /** 存储名称 */
  storage?: string
}

/** 首行是任务类型，次行是对象和去向 */
function TaskContent({ type, config, storage }: TaskContentProps) {
  const stored = type === 'backup' || type === 'cutoff'
  const target = stored
    ? (config.targets ?? []).join(', ')
    : type === 'url' && `${config.method || 'GET'} ${config.url}`

  return (
    <>
      <div className="truncate">{taskTypeLabel(type, config.type)}</div>
      {target && (
        <Flex className="text-xs">
          <Typography.Text type="secondary" className="text-xs" ellipsis={{ tooltip: target }}>
            {target}
          </Typography.Text>
          {stored && (
            <Typography.Text type="secondary" className="shrink-0 text-xs whitespace-pre">
              {` → ${storage ?? '-'} · ${$gettext('Retention Count')} ${config.keep}`}
            </Typography.Text>
          )}
        </Flex>
      )}
    </>
  )
}
