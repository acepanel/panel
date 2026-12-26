import { PlusOutlined } from '@ant-design/icons'
import { Badge, Button, Checkbox, Flex, Form, type BadgeProps } from 'antd'
import { useState } from 'react'

import container from '@/api/panel/container'
import PtyTerminalModal from '@/components/common/PtyTerminalModal'
import BulkDeleteButton from '@/components/system/BulkDeleteButton'
import type { DataTableColumn } from '@/components/system/DataTable'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions, { type RowAction } from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { openInFiles } from '@/utils/navigation'
import { queryClient } from '@/utils/query'

import ComposeFormModal from './ComposeFormModal'
import ComposeLogModal from './ComposeLogModal'
import { containerStatus } from './containerStatus'
import { useResourceList } from './hooks/useResourceList'
import ResourceTable from './ResourceTable'

const listKey = ['container', 'composeList']

/** 状态原文没有容器时为 unknown，否则形如 running(2), exited(1) */
const composeStatus = (status: string): BadgeProps => {
  const parts = [...status.matchAll(/(\w+)\((\d+)\)/g)].map(([, state, count]) => ({
    count,
    ...containerStatus(state),
  }))
  if (parts.length === 0) return containerStatus()
  return {
    status: parts.length > 1 ? 'warning' : parts[0]!.status,
    text: parts.map(({ text, count }) => `${text} (${count})`).join(', '),
  }
}

type ModalName = 'form' | 'log' | 'up'

export default function ComposeView() {
  const [opened, setOpened] = useState<ModalName>()
  // 弹窗对应的编排，为空时新建
  const [name, setName] = useState('')
  const [upCommand, setUpCommand] = useState('')

  const { error, refreshProps, tableProps, bulkDeleteProps, deleteAction } = useResourceList({
    queryKey: listKey,
    fetch: container.composeList,
    remove: container.composeRemove,
    deleteNote: $gettext('The containers and the compose directory will also be deleted'),
  })

  const openModal = (modal: ModalName, name = '') => {
    setName(name)
    setOpened(modal)
  }

  const modalProps = (modal: ModalName) => ({
    open: opened === modal,
    onOpenChange: (open: boolean) => setOpened(open ? modal : undefined),
  })

  const handleUp = (row: any, force: boolean) => {
    const command = `docker compose -f ${row.path}/docker-compose.yml up -d`
    setUpCommand(force ? `${command} --pull always` : command)
    openModal('up', row.name)
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: 150,
      resizable: true,
      ellipsis: true,
      render: (_, row) => <a onClick={() => openModal('form', row.name)}>{row.name}</a>,
    },
    {
      title: $gettext('Status'),
      key: 'status',
      width: 200,
      resizable: true,
      ellipsis: true,
      render: (_, row) => <Badge {...composeStatus(row.status)} />,
    },
    {
      title: $gettext('Directory'),
      key: 'path',
      minWidth: 220,
      resizable: true,
      ellipsis: true,
      render: (_, row) => <a onClick={() => openInFiles(row.path)}>{row.path}</a>,
    },
    {
      title: $gettext('Creation Time'),
      key: 'created_at',
      width: 190,
      resizable: true,
      render: (_, row) => formatDateTime(row.created_at),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 200,
      render: (_, row) => (
        <Actions
          row={row}
          onLog={() => openModal('log', row.name)}
          onUp={(force) => handleUp(row, force)}
          onEdit={() => openModal('form', row.name)}
          deleteAction={deleteAction(row.name, row.name)}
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
      {$gettext('Create Compose')}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton {...refreshProps} />}>
        {createButton}
        <BulkDeleteButton {...bulkDeleteProps} />
      </TableToolbar>
      <ResourceTable {...tableProps} rowKey="name" columns={columns} emptyAction={createButton} />
      <ComposeFormModal {...modalProps('form')} name={name} />
      <ComposeLogModal {...modalProps('log')} name={name} />
      <PtyTerminalModal
        {...modalProps('up')}
        title={`${$gettext('Starting Compose')} - ${name}`}
        command={upCommand}
        onComplete={() => void queryClient.invalidateQueries({ queryKey: listKey })}
      />
    </>
  )
}

interface ActionsProps {
  row: any
  onLog: () => void
  onUp: (force: boolean) => void
  onEdit: () => void
  deleteAction: RowAction
}

/** 每行各有一份启动选项，不会带到别的行 */
function Actions({ row, onLog, onUp, onEdit, deleteAction }: ActionsProps) {
  const [form] = Form.useForm<{ force: boolean }>()
  const { name, status } = row

  const handleStop = async () => {
    await container.composeDown(name)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Stop successful'))
  }

  return (
    <RowActions
      actions={[
        { key: 'log', label: $gettext('Logs'), onClick: onLog },
        {
          key: 'start',
          label: $gettext('Start'),
          confirm: {
            okText: $gettext('Start'),
            content: (
              <Form form={form} preserve={false} initialValues={{ force: false }}>
                <Flex vertical gap="small">
                  {$gettext('Are you sure you want to start compose %{ name }?', { name })}
                  <Form.Item name="force" valuePropName="checked" noStyle>
                    <Checkbox>{$gettext('Force pull images')}</Checkbox>
                  </Form.Item>
                </Flex>
              </Form>
            ),
          },
          onClick: () => onUp(form.getFieldsValue().force),
        },
        { key: 'edit', label: $gettext('Edit'), onClick: onEdit },
        status !== 'unknown' && {
          key: 'stop',
          label: $gettext('Stop'),
          confirm: {
            okText: $gettext('Stop'),
            content: $gettext('Are you sure you want to stop compose %{ name }?', { name }),
          },
          onClick: handleStop,
        },
        deleteAction,
      ]}
    />
  )
}
