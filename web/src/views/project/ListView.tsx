import { PlusOutlined } from '@ant-design/icons'
import { Badge, Button, Checkbox, Flex, Form, Tag, Typography, type BadgeProps } from 'antd'
import { useState } from 'react'

import project from '@/api/panel/project'
import systemctl from '@/api/panel/systemctl'
import RealtimeLogModal from '@/components/common/RealtimeLogModal'
import AppSwitch from '@/components/system/AppSwitch'
import BulkDeleteButton from '@/components/system/BulkDeleteButton'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { useBulkDelete } from '@/hooks/useBulkDelete'
import { usePagedTable } from '@/hooks/usePagedTable'
import { message } from '@/utils/feedback'
import { formatBytes, formatPercent } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { openInFiles } from '@/utils/navigation'
import { queryClient } from '@/utils/query'

import CreateModal from './CreateModal'
import EditModal from './EditModal'
import ProxyModal from './ProxyModal'
import { isRunning, listKey, refreshAfterStart, refreshList, typeLabels } from './shared'

type ModalName = 'create' | 'edit' | 'log' | 'proxy'

/** 输出写入文件时读文件，启停信息始终在 journal 里 */
const logSources = ({ name, standard_output, standard_error }: any) => {
  const [output, error] = [standard_output, standard_error].map(
    (target?: string) => target?.match(/^(?:file|append|truncate):(.+)/)?.[1],
  )
  const journal = { label: 'journal', source: { service: name } }
  const files = [
    ...(output ? [{ label: $gettext('Standard Output'), source: { path: output } }] : []),
    ...(error && error !== output
      ? [{ label: $gettext('Standard Error'), source: { path: error } }]
      : []),
  ]
  return output ? [...files, journal] : [journal, ...files]
}

export default function ListView({ type }: { type: string }) {
  const [keyword, setKeyword] = useState('')
  const [modal, setModal] = useState<ModalName>()
  const [current, setCurrent] = useState<any>({ id: 0, name: '' })

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: [...listKey, type, keyword],
    queryFn: (page, pageSize) => muteAlert(() => project.list(type, page, pageSize, keyword)),
  })
  const { count, rowSelection, unselect, bulkDelete } = useBulkDelete<number>({
    remove: (id) => project.delete(id),
    queryKey: listKey,
  })

  const openModal = (name: ModalName, row?: any) => {
    setModal(name)
    if (row) setCurrent(row)
  }

  const modalProps = (name: ModalName) => ({
    open: modal === name,
    onOpenChange: (open: boolean) => setModal(open ? name : undefined),
  })

  const handleAutostart = async (name: string, enabled: boolean) => {
    await (enabled ? systemctl.enable(name) : systemctl.disable(name))
    await refreshList()
    message.success(enabled ? $gettext('Autostart enabled') : $gettext('Autostart disabled'))
  }

  const types = typeLabels()

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: 150,
      resizable: true,
      render: (_, row) => (
        <Flex vertical align="start">
          <a
            className="max-w-full truncate"
            title={row.name}
            onClick={() => openModal('edit', row)}
          >
            {row.name}
          </a>
          {row.description && (
            <Typography.Text
              type="secondary"
              className="text-xs"
              ellipsis={{ tooltip: row.description }}
            >
              {row.description}
            </Typography.Text>
          )}
        </Flex>
      ),
    },
    {
      title: $gettext('Status'),
      key: 'status',
      width: 130,
      render: (_, row) => (
        <Flex vertical align="start">
          <Status value={row.status} onFailedClick={() => openModal('log', row)} />
          {/* 停止后仍会返回上次启动至今的时长 */}
          {row.status === 'active' && (
            <Typography.Text type="secondary" className="ms-3.5 text-xs">
              {row.uptime}
            </Typography.Text>
          )}
        </Flex>
      ),
    },
    ...(type === 'all'
      ? [
          {
            title: $gettext('Type'),
            key: 'type',
            width: 95,
            render: (_: unknown, row: any) => <Tag>{types[row.type] ?? row.type}</Tag>,
          },
        ]
      : []),
    {
      title: $gettext('CPU'),
      key: 'cpu',
      width: 85,
      align: 'end',
      render: (_, row) => (row.pid ? `${formatPercent(row.cpu)}%` : '-'),
    },
    {
      title: $gettext('Memory'),
      key: 'memory',
      width: 115,
      align: 'end',
      render: (_, row) =>
        row.pid ? (
          <Flex vertical>
            {formatBytes(row.memory)}
            {row.memory_limit > 0 && (
              <Typography.Text type="secondary" className="text-xs">
                / {formatBytes(row.memory_limit)}
              </Typography.Text>
            )}
          </Flex>
        ) : (
          '-'
        ),
    },
    {
      title: $gettext('Autostart'),
      key: 'enabled',
      width: 100,
      render: (_, row) => (
        <AppSwitch
          size="small"
          value={row.enabled}
          onChange={(enabled) => handleAutostart(row.name, enabled)}
        />
      ),
    },
    {
      title: $gettext('Directory'),
      key: 'root_dir',
      minWidth: 190,
      resizable: true,
      ellipsis: true,
      render: (_, row) => <a onClick={() => openInFiles(row.root_dir)}>{row.root_dir}</a>,
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 195,
      render: (_, row) => (
        <Actions
          row={row}
          onOpen={(name) => openModal(name, row)}
          onDeleted={() => unselect(row.id)}
        />
      ),
    },
  ]

  const createButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => openModal('create')}>
      {$gettext('Create Project')}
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
        <BulkDeleteButton count={count} countdown={5} onConfirm={bulkDelete} />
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
          emptyAction={!keyword && createButton}
        />
      )}
      <CreateModal {...modalProps('create')} type={type} />
      <EditModal {...modalProps('edit')} project={current} />
      <RealtimeLogModal {...modalProps('log')} name={current.name} sources={logSources(current)} />
      <ProxyModal {...modalProps('proxy')} project={current} />
    </>
  )
}

interface StatusProps {
  /** systemd 的 ActiveState */
  value: string
  onFailedClick: () => void
}

function Status({ value, onFailedClick }: StatusProps) {
  if (value === 'failed') {
    const logLink = (
      <a className="text-error" title={$gettext('Logs')} onClick={onFailedClick}>
        {$gettext('Failed')}
      </a>
    )
    return <Badge status="error" text={logLink} />
  }

  const states: Record<string, BadgeProps> = {
    active: { status: 'success', text: $gettext('Running') },
    activating: { status: 'processing', text: $gettext('Starting') },
    reloading: { status: 'processing', text: $gettext('Reloading') },
    deactivating: { status: 'processing', text: $gettext('Stopping') },
    inactive: { status: 'default', text: $gettext('Stopped') },
  }
  return <Badge {...(states[value] ?? { status: 'default', text: value || $gettext('Unknown') })} />
}

interface ActionsProps {
  row: any
  onOpen: (name: ModalName) => void
  onDeleted: () => void
}

/** 每行各有一份删除选项，不会带到别的行 */
function Actions({ row, onOpen, onDeleted }: ActionsProps) {
  const [form] = Form.useForm<{ websites: boolean }>()
  const running = isRunning(row.status)

  const handleStart = async () => {
    try {
      await systemctl.start(row.name)
    } finally {
      await refreshAfterStart()
    }
    message.success($gettext('Started successfully'))
  }

  const handleStop = async () => {
    await systemctl.stop(row.name)
    await refreshList()
    message.success($gettext('Stopped successfully'))
  }

  const handleRestart = async () => {
    try {
      await systemctl.restart(row.name)
    } finally {
      void refreshAfterStart()
    }
    message.success($gettext('Restarted successfully'))
  }

  const handleReload = async () => {
    await systemctl.reload(row.name)
    void refreshList()
    message.success($gettext('Reloaded successfully'))
  }

  const handleDelete = async () => {
    // 不删除时只解除网站绑定
    const { websites } = form.getFieldsValue()
    await project.delete(row.id, websites)
    onDeleted()
    void refreshList()
    if (websites) void queryClient.invalidateQueries({ queryKey: ['website'] })
    message.success($gettext('Deleted successfully'))
  }

  return (
    <RowActions
      actions={[
        running
          ? {
              key: 'stop',
              label: $gettext('Stop'),
              confirm: {
                content: $gettext('Are you sure you want to stop %{ service }?', {
                  service: row.name,
                }),
                okText: $gettext('Stop'),
              },
              onClick: handleStop,
            }
          : { key: 'start', label: $gettext('Start'), onClick: handleStart },
        { key: 'log', label: $gettext('Logs'), onClick: () => onOpen('log') },
        { key: 'edit', label: $gettext('Edit'), onClick: () => onOpen('edit') },
        running && { key: 'restart', label: $gettext('Restart'), onClick: handleRestart },
        row.status === 'active' && {
          key: 'reload',
          label: $gettext('Reload'),
          onClick: handleReload,
        },
        { key: 'proxy', label: $gettext('Reverse Proxy'), onClick: () => onOpen('proxy') },
        deleteAction({
          content: (
            <Form form={form} preserve={false} initialValues={{ websites: false }}>
              <Flex vertical gap="small">
                <strong>
                  {$gettext('Are you sure you want to delete project %{ name }?', {
                    name: row.name,
                  })}
                </strong>
                <Form.Item name="websites" valuePropName="checked" noStyle>
                  <Checkbox>{$gettext('Also delete bound websites')}</Checkbox>
                </Form.Item>
              </Flex>
            </Form>
          ),
          countdown: 5,
          onClick: handleDelete,
        }),
      ]}
    />
  )
}
