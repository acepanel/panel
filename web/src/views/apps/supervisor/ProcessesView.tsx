import { PlusOutlined } from '@ant-design/icons'
import { Badge, Button, Typography, type BadgeProps } from 'antd'
import { useState } from 'react'

import supervisor from '@/api/apps/supervisor'
import file from '@/api/panel/file'
import RealtimeLogModal from '@/components/common/RealtimeLogModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { useServiceRunning } from '@/hooks/useServiceRunning'
import { formatShortDuration } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import AddProcessModal from './AddProcessModal'
import EditProcessModal from './EditProcessModal'

// 第二段写 load，服务启停后随负载状态一起重取
const listKey = ['supervisor', 'load', 'processes']

const refreshProcesses = () => void queryClient.invalidateQueries({ queryKey: listKey })

// supervisor 把这几种都算作已启动，再启动会报错
const runningStates = ['RUNNING', 'STARTING', 'BACKOFF']

/** 未列出的状态原样显示 */
const processStatus = (status: string): { badge: BadgeProps['status']; text: string } => {
  switch (status) {
    case 'RUNNING':
      return { badge: 'success', text: $gettext('Running') }
    case 'STARTING':
      return { badge: 'processing', text: $gettext('Starting') }
    case 'STOPPING':
      return { badge: 'processing', text: $gettext('Stopping') }
    case 'STOPPED':
      return { badge: 'default', text: $gettext('Stopped') }
    case 'BACKOFF':
      return { badge: 'warning', text: status }
    case 'FATAL':
      return { badge: 'error', text: $gettext('Failed') }
    default:
      return { badge: 'default', text: status }
  }
}

// supervisorctl 输出形如 3 days, 4:12:09
const formatUptime = (uptime: string) => {
  const match = uptime.match(/(?:(\d+) days?, )?(\d+):(\d+):(\d+)/)
  if (!match) return '-'
  const [days = 0, hours = 0, minutes = 0, seconds = 0] = match.slice(1).map((n) => Number(n ?? 0))
  return formatShortDuration(days * 86400 + hours * 3600 + minutes * 60 + seconds)
}

export default function ProcessesView({ service }: { service: string }) {
  const [addOpen, setAddOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editName, setEditName] = useState('')
  const [logOpen, setLogOpen] = useState(false)
  const [logProcess, setLogProcess] = useState({ name: '', path: '' })

  const status = useServiceRunning(service)
  // 服务停止时读不到进程
  const stopped = status.data === false
  const { items, loading, pagination, refresh, ...processes } = usePagedTable({
    queryKey: listKey,
    queryFn: (page, pageSize) => muteAlert(() => supervisor.processes(page, pageSize)),
    enabled: status.data === true,
  })
  const error = status.error ?? (stopped ? null : processes.error)

  const handleRefresh = async () => {
    const { data: running } = await status.refetch()
    if (running) await refresh()
  }

  const act = async (request: Promise<unknown>, text: string) => {
    await request
    refreshProcesses()
    message.success(text)
  }

  const handleEdit = (name: string) => {
    setEditName(name)
    setEditOpen(true)
  }

  const handleShowLog = async (name: string) => {
    setLogProcess({ name, path: await supervisor.processLog(name) })
    setLogOpen(true)
  }

  const handleClearRowLog = async (name: string) => {
    await file.truncate(await supervisor.processLog(name))
    message.success($gettext('Cleared successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      dataIndex: 'name',
      minWidth: 200,
      resizable: true,
      ellipsis: true,
      render: (name) => <a onClick={() => handleEdit(name)}>{name}</a>,
    },
    {
      title: $gettext('Status'),
      key: 'status',
      dataIndex: 'status',
      width: 140,
      resizable: true,
      render: (status, { name }) => {
        const { badge, text } = processStatus(status)
        if (badge !== 'error') return <Badge status={badge} text={text} />
        return (
          <Typography.Link
            type="danger"
            title={$gettext('Logs')}
            onClick={() => void handleShowLog(name)}
          >
            <Badge status={badge} />
            <span className="ms-2 underline underline-offset-4">{text}</span>
          </Typography.Link>
        )
      },
    },
    {
      title: 'PID',
      key: 'pid',
      dataIndex: 'pid',
      width: 120,
      resizable: true,
      className: 'tabular-nums',
      render: (pid) => pid || '-',
    },
    {
      title: $gettext('Uptime'),
      key: 'uptime',
      dataIndex: 'uptime',
      width: 140,
      resizable: true,
      className: 'tabular-nums',
      render: (uptime) => formatUptime(uptime),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 260,
      render: (_, { name, status }) => {
        const running = runningStates.includes(status)
        return (
          <RowActions
            max={running ? 4 : 3}
            actions={[
              running && {
                key: 'stop',
                label: $gettext('Stop'),
                confirm: {
                  content: $gettext('Are you sure you want to stop process %{ name }?', { name }),
                  okText: $gettext('Stop'),
                },
                onClick: () => act(supervisor.stopProcess(name), $gettext('Stopped successfully')),
              },
              running && {
                key: 'restart',
                label: $gettext('Restart'),
                confirm: {
                  content: $gettext('Are you sure you want to restart process %{ name }?', {
                    name,
                  }),
                  okText: $gettext('Restart'),
                },
                onClick: () =>
                  act(supervisor.restartProcess(name), $gettext('Restarted successfully')),
              },
              !running && {
                key: 'start',
                label: $gettext('Start'),
                onClick: () => act(supervisor.startProcess(name), $gettext('Started successfully')),
              },
              { key: 'log', label: $gettext('Logs'), onClick: () => handleShowLog(name) },
              { key: 'edit', label: $gettext('Edit'), onClick: () => handleEdit(name) },
              {
                key: 'clear',
                label: $gettext('Clear Log'),
                confirm: {
                  type: 'danger',
                  title: `${$gettext('Clear Log')} - ${name}`,
                  content: $gettext('Are you sure you want to clear the log?'),
                  okText: $gettext('Clear'),
                },
                onClick: () => handleClearRowLog(name),
              },
              deleteAction({
                name,
                onClick: () =>
                  act(supervisor.deleteProcess(name), $gettext('Deleted successfully')),
              }),
            ]}
          />
        )
      },
    },
  ]

  const addButton = (
    <Button
      type="primary"
      icon={<PlusOutlined />}
      disabled={stopped}
      onClick={() => setAddOpen(true)}
    >
      {$gettext('Add Process')}
    </Button>
  )

  return (
    <div>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={handleRefresh} />}>
        {addButton}
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={handleRefresh} />
      ) : (
        <DataTable
          rowKey="name"
          striped
          loading={loading || status.isPending}
          columns={columns}
          dataSource={stopped ? [] : items}
          pagination={!stopped && pagination}
          emptyText={stopped ? $gettext('Service Not Running') : undefined}
          emptyAction={!stopped && addButton}
        />
      )}
      <AddProcessModal open={addOpen} onOpenChange={setAddOpen} onSaved={refreshProcesses} />
      <EditProcessModal
        open={editOpen}
        onOpenChange={setEditOpen}
        name={editName}
        onSaved={refreshProcesses}
      />
      <RealtimeLogModal
        open={logOpen}
        onOpenChange={setLogOpen}
        name={logProcess.name}
        path={logProcess.path}
        clearable={!!logProcess.path}
      />
    </div>
  )
}
