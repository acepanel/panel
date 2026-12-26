import { PlusOutlined } from '@ant-design/icons'
import { Badge, Button } from 'antd'
import { useState } from 'react'

import container from '@/api/panel/container'
import ws from '@/api/ws'
import PtyTerminalModal from '@/components/common/PtyTerminalModal'
import RealtimeLogModal from '@/components/common/RealtimeLogModal'
import TagList from '@/components/common/TagList'
import BulkDeleteButton from '@/components/system/BulkDeleteButton'
import type { DataTableColumn } from '@/components/system/DataTable'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions, { type RowAction } from '@/components/system/RowActions'
import SearchInput from '@/components/system/SearchInput'
import StackedCell from '@/components/system/StackedCell'
import TableToolbar from '@/components/system/TableToolbar'
import { useBulkDelete } from '@/hooks/useBulkDelete'
import { usePagedTable } from '@/hooks/usePagedTable'
import { runBulk } from '@/utils/bulk'
import { wrapIPv6 } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import {
  availableActions,
  deleteAction,
  needsConfirm,
  type ContainerAction,
} from './containerActions'
import ContainerBulkActions from './ContainerBulkActions'
import ContainerCreate from './ContainerCreate'
import ContainerInfoModal from './ContainerInfoModal'
import ContainerRenameModal from './ContainerRenameModal'
import { containerStatus } from './containerStatus'
import PruneButton from './PruneButton'
import ResourceTable from './ResourceTable'

const listKey = ['container', 'containerList']

/** 状态原文形如 Exited (137) 3 hours ago、Up 2 days (unhealthy) */
const statusDetail = (status: string) => ({
  exitCode: Number(/^Exited \((\d+)\)/.exec(status)?.[1] ?? 0),
  unhealthy: status.endsWith('(unhealthy)'),
})

const range = (start: number, end: number) => (start === end ? `${start}` : `${start}-${end}`)

/** 未发布到主机的只显示容器端口 */
const portText = (port: any) => {
  const target = `${range(port.container_start, port.container_end)}/${port.protocol}`
  if (!port.host_start) return target
  const host = port.host ? `${wrapIPv6(port.host)}:` : ''
  return `${host}${range(port.host_start, port.host_end)}->${target}`
}

type ModalName = 'form' | 'info' | 'terminal' | 'log' | 'rename'

export default function ContainerView() {
  const [keyword, setKeyword] = useState('')
  const [opened, setOpened] = useState<ModalName>()
  // 弹窗对应的容器，为空时新建
  const [current, setCurrent] = useState<any>()
  // 操作进行中的容器 ID
  const [busyIds, setBusyIds] = useState<string[]>([])

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: [...listKey, keyword],
    queryFn: (page, pageSize) => muteAlert(() => container.containerList(page, pageSize, keyword)),
  })
  const { selectedRowKeys, setSelectedRowKeys, count, unselect, rowSelection } =
    useBulkDelete<string>({ remove: container.containerRemove, queryKey: listKey })

  const deletion = deleteAction()

  const openModal = (name: ModalName, row?: any) => {
    setCurrent(row)
    setOpened(name)
  }

  const modalProps = (name: ModalName) => ({
    open: opened === name,
    onOpenChange: (open: boolean) => setOpened(open ? name : undefined),
  })

  /** 执行期间标记这些容器，结束后刷新列表 */
  const track = async <T,>(ids: string[], request: () => Promise<T>) => {
    setBusyIds((prev) => [...prev, ...ids])
    try {
      return await request()
    } finally {
      await queryClient.invalidateQueries({ queryKey: listKey })
      setBusyIds((prev) => prev.filter((id) => !ids.includes(id)))
    }
  }

  // 失败的保留勾选，可直接重试
  const handleBulk = async (action: ContainerAction) => {
    const failed = await track(selectedRowKeys, () =>
      runBulk(selectedRowKeys, {
        run: action.request,
        success: action.success,
        nameOf: (id) => items.find((item) => item.id === id)?.name ?? id.slice(0, 12),
      }),
    )
    setSelectedRowKeys(failed)
  }

  const run = async (action: ContainerAction, id: string) => {
    await track([id], () => action.request(id))
    message.success(action.success)
  }

  const toRowAction = (action: ContainerAction, row: any): RowAction => ({
    key: action.key,
    label: action.label,
    disabled: busyIds.includes(row.id),
    confirm: needsConfirm(action)
      ? {
          content: $gettext('Are you sure you want to stop %{ service }?', { service: row.name }),
          okText: action.label,
        }
      : undefined,
    onClick: () => run(action, row.id),
  })

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Container Name'),
      key: 'name',
      minWidth: 180,
      resizable: true,
      render: (_, row) => (
        <StackedCell note={row.image} onClick={() => openModal('info', row)}>
          {row.name}
        </StackedCell>
      ),
    },
    {
      title: $gettext('Status'),
      key: 'state',
      width: 200,
      resizable: true,
      render: (_, row) => (
        <StackedCell note={row.status}>
          <Badge
            {...containerStatus(row.state, statusDetail(row.status))}
            {...(busyIds.includes(row.id) && { status: 'processing' })}
          />
        </StackedCell>
      ),
    },
    {
      title: $gettext('Ports (Host->Container)'),
      key: 'ports',
      minWidth: 220,
      resizable: true,
      render: (_, row) => <TagList items={row.ports.map(portText)} />,
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 230,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'log', label: $gettext('Logs'), onClick: () => openModal('log', row) },
            row.state === 'running' && {
              key: 'terminal',
              label: $gettext('Terminal'),
              onClick: () => openModal('terminal', row),
            },
            ...availableActions(row.state).map((action) => toRowAction(action, row)),
            {
              key: 'edit',
              label: $gettext('Edit'),
              disabled: busyIds.includes(row.id),
              onClick: () => openModal('form', row),
            },
            { key: 'rename', label: $gettext('Rename'), onClick: () => openModal('rename', row) },
            {
              ...toRowAction(deletion, row),
              danger: true,
              confirm: {
                content: $gettext('Are you sure you want to delete %{ name }?', { name: row.name }),
              },
              onClick: async () => {
                await run(deletion, row.id)
                unselect(row.id)
              },
            },
          ]}
        />
      ),
    },
  ]

  const createButton = (
    <Button
      type="primary"
      icon={<PlusOutlined />}
      disabled={!!error}
      onClick={() => openModal('form')}
    >
      {$gettext('Create Container')}
    </Button>
  )

  return (
    <>
      <TableToolbar
        extra={
          <>
            <SearchInput onSearch={setKeyword} />
            <RefreshButton loading={loading} onClick={refresh} />
          </>
        }
      >
        {createButton}
        {count > 0 ? (
          <ContainerBulkActions count={count} onRun={handleBulk} />
        ) : (
          <PruneButton
            label={$gettext('Cleanup Containers')}
            content={$gettext('This will delete all stopped containers')}
            disabled={!!error}
            prune={container.containerPrune}
            queryKey={listKey}
          />
        )}
        <BulkDeleteButton count={count} onConfirm={() => handleBulk(deletion)} />
      </TableToolbar>
      <ResourceTable
        rowKey="id"
        columns={columns}
        dataSource={items}
        loading={loading}
        error={error}
        onRetry={refresh}
        pagination={pagination}
        rowSelection={rowSelection}
        emptyAction={!keyword && createButton}
      />
      <ContainerCreate
        {...modalProps('form')}
        editId={current?.id}
        name={current?.name}
        onReplaced={unselect}
      />
      <ContainerInfoModal {...modalProps('info')} containerId={current?.id} name={current?.name} />
      <RealtimeLogModal {...modalProps('log')} name={current?.name} container={current?.name} />
      <ContainerRenameModal {...modalProps('rename')} id={current?.id} name={current?.name} />
      <PtyTerminalModal
        {...modalProps('terminal')}
        title={`${$gettext('Terminal')} - ${current?.name}`}
        command={`docker exec -it ${current?.name} sh`}
        connect={() => ws.container(current.id)}
      />
    </>
  )
}
