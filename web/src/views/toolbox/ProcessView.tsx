import { Select, type MenuProps } from 'antd'
import { useState } from 'react'

import process from '@/api/panel/process'
import ContextMenu from '@/components/common/ContextMenu'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { useRemoteSort } from '@/hooks/useRemoteSort'
import { useResponsive } from '@/hooks/useResponsive'
import { confirmAction } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import ProcessDetailModal from './process/ProcessDetailModal'
import ProcessStatus from './process/ProcessStatus'

const listKey = ['process', 'list']

// Linux 信号编号
const signals = {
  SIGHUP: 1,
  SIGINT: 2,
  SIGKILL: 9,
  SIGUSR1: 10,
  SIGUSR2: 12,
  SIGTERM: 15,
  SIGCONT: 18,
  SIGSTOP: 19,
}

type Signal = keyof typeof signals

const otherSignals = (): { key: Signal; label: string }[] => [
  { key: 'SIGSTOP', label: $gettext('Stop (SIGSTOP)') },
  { key: 'SIGCONT', label: $gettext('Continue (SIGCONT)') },
  { key: 'SIGINT', label: $gettext('Interrupt (SIGINT)') },
  { key: 'SIGHUP', label: $gettext('Hang Up (SIGHUP)') },
  { key: 'SIGUSR1', label: $gettext('User Signal 1 (SIGUSR1)') },
  { key: 'SIGUSR2', label: $gettext('User Signal 2 (SIGUSR2)') },
]

const menuItems = (): MenuProps['items'] => {
  const others = otherSignals()
  return [
    { key: 'detail', label: $gettext('View Details') },
    { type: 'divider' },
    { key: 'SIGTERM', label: $gettext('Terminate (SIGTERM)') },
    { key: 'SIGKILL', label: $gettext('Kill (SIGKILL)'), danger: true },
    { type: 'divider' },
    ...others.slice(0, 2),
    { type: 'divider' },
    ...others.slice(2),
  ]
}

const nameOf = ({ name, pid }: any) => `${name} (${pid})`

const confirmText = (row: any, signal: Signal) =>
  $gettext('Are you sure you want to send %{ signal } to process %{ pid }?', {
    signal,
    pid: nameOf(row),
  })

const sendSignal = async (row: any, signal: Signal) => {
  await process.signal(row.pid, signals[signal])
  void queryClient.invalidateQueries({ queryKey: listKey })
  message.success(
    $gettext('Signal %{ signal } has been sent to process %{ pid }', { signal, pid: nameOf(row) }),
  )
}

export default function ProcessView() {
  const { isMobile } = useResponsive()
  const [keyword, setKeyword] = useState('')
  const [status, setStatus] = useState('')
  const [menu, setMenu] = useState<{ x: number; y: number; row: any } | null>(null)
  const [detailOpen, setDetailOpen] = useState(false)
  const [detailItem, setDetailItem] = useState<any>()

  const { sortParams, sortOrderOf, handleTableChange } = useRemoteSort({
    key: 'cpu',
    order: 'descend',
  })
  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: [...listKey, sortParams, status, keyword],
    queryFn: (page, pageSize) =>
      muteAlert(() =>
        process.list({
          page,
          limit: pageSize,
          ...sortParams,
          status: status || undefined,
          keyword: keyword || undefined,
        }),
      ),
    defaultPageSize: 50,
    pageSizes: [50, 100, 200, 500],
  })

  const handleDetail = (row: any) => {
    setDetailItem(row)
    setDetailOpen(true)
  }

  const handleMenuSelect = (key: string) => {
    if (!menu) return
    const { row } = menu
    if (key === 'detail') return handleDetail(row)
    const signal = key as Signal
    void confirmAction({
      title: $gettext('Confirm'),
      content: confirmText(row, signal),
      onConfirm: () => sendSignal(row, signal),
    })
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      dataIndex: 'name',
      minWidth: 130,
      resizable: true,
      ellipsis: true,
      sorter: true,
      sortOrder: sortOrderOf('name'),
      render: (name, row) => <a onClick={() => handleDetail(row)}>{name}</a>,
    },
    {
      title: 'PID',
      key: 'pid',
      dataIndex: 'pid',
      width: 78,
      align: 'end',
      sorter: true,
      sortOrder: sortOrderOf('pid'),
    },
    {
      title: 'CPU',
      key: 'cpu',
      width: 82,
      align: 'end',
      sorter: true,
      sortOrder: sortOrderOf('cpu'),
      render: (_, row) => `${row.cpu.toFixed(2)}%`,
    },
    {
      title: $gettext('Memory'),
      key: 'rss',
      width: 102,
      align: 'end',
      sorter: true,
      sortOrder: sortOrderOf('rss'),
      render: (_, row) => formatBytes(row.rss),
    },
    {
      title: $gettext('User'),
      key: 'username',
      dataIndex: 'username',
      width: 90,
      ellipsis: true,
    },
    {
      title: $gettext('Status'),
      key: 'status',
      width: 92,
      render: (_, row) => <ProcessStatus status={row.status} />,
    },
    {
      title: $gettext('Threads'),
      key: 'num_threads',
      dataIndex: 'num_threads',
      width: 88,
      align: 'end',
      sorter: true,
      sortOrder: sortOrderOf('num_threads'),
    },
    {
      title: $gettext('Start Time'),
      key: 'start_time',
      dataIndex: 'start_time',
      width: 164,
      className: 'tabular-nums',
      sorter: true,
      sortOrder: sortOrderOf('start_time'),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 174,
      render: (_, row) => (
        <RowActions
          actions={[
            {
              key: 'SIGTERM',
              label: $gettext('Terminate'),
              confirm: {
                content: confirmText(row, 'SIGTERM'),
                okText: $gettext('Terminate'),
              },
              onClick: () => sendSignal(row, 'SIGTERM'),
            },
            // 触屏没有右键菜单
            ...(isMobile ? otherSignals() : []).map(({ key, label }) => ({
              key,
              label,
              confirm: { content: confirmText(row, key) },
              onClick: () => sendSignal(row, key),
            })),
            {
              key: 'SIGKILL',
              label: $gettext('Force Stop'),
              danger: true,
              confirm: {
                type: 'danger',
                content: confirmText(row, 'SIGKILL'),
                okText: $gettext('Force Stop'),
              },
              onClick: () => sendSignal(row, 'SIGKILL'),
            },
          ]}
        />
      ),
    },
  ]

  return (
    <div className="flex h-[calc(100dvh-15.5rem)] min-h-100 flex-col max-md:h-[calc(100dvh-13rem)]">
      <TableToolbar
        extra={
          <>
            <Select
              className="md:w-40"
              options={[
                { label: $gettext('All Status'), value: '' },
                { label: $gettext('Running'), value: 'R' },
                { label: $gettext('Sleeping'), value: 'S' },
                { label: $gettext('Stopped'), value: 'T' },
                { label: $gettext('Idle'), value: 'I' },
                { label: $gettext('Zombie'), value: 'Z' },
                { label: $gettext('Waiting'), value: 'W' },
                { label: $gettext('Locked'), value: 'L' },
              ]}
              value={status}
              onChange={setStatus}
            />
            <SearchInput placeholder={$gettext('Search by PID or name')} onSearch={setKeyword} />
            <RefreshButton loading={loading} onClick={refresh} />
          </>
        }
      />
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable
          rowKey="pid"
          size="small"
          striped
          virtual
          fill
          onRow={(row) => ({
            onContextMenu: (e) => {
              e.preventDefault()
              setMenu({ x: e.clientX, y: e.clientY, row })
            },
          })}
          loading={loading}
          columns={columns}
          dataSource={items}
          pagination={pagination}
          onChange={handleTableChange}
        />
      )}
      <ContextMenu
        point={menu}
        items={menuItems()}
        onSelect={handleMenuSelect}
        onClose={() => setMenu(null)}
      />
      <ProcessDetailModal
        open={detailOpen}
        onOpenChange={setDetailOpen}
        pid={detailItem?.pid}
        name={detailItem?.name}
      />
    </div>
  )
}
