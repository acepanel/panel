import { CopyOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Descriptions, Flex, Form, Input, Switch } from 'antd'
import { useState } from 'react'

import webhook from '@/api/panel/webhook'
import CommonEditor from '@/components/common/CommonEditor'
import AppButton from '@/components/system/AppButton'
import AppModal from '@/components/system/AppModal'
import AppSwitch from '@/components/system/AppSwitch'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import FormGrid from '@/components/system/FormGrid'
import LoadError from '@/components/system/LoadError'
import ModalFooter from '@/components/system/ModalFooter'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import StackedCell from '@/components/system/StackedCell'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { copyText } from '@/utils/clipboard'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

const listKey = ['webhook', 'list']

const defaultModel = () => ({
  name: '',
  script: '#!/bin/bash\n\n',
  raw: false,
  user: 'root',
  status: true,
})

type Model = ReturnType<typeof defaultModel>

const fromRow = (row: any): Model => ({
  name: row.name,
  script: row.script,
  raw: row.raw,
  // 创建时可留空，更新时必填
  user: row.user || 'root',
  status: row.status,
})

const urlOf = (key: string) => `${window.location.origin}/webhook/${key}`

const neverCalled = (row: any) => !row.last_call_at || row.last_call_at === '0001-01-01T00:00:00Z'

export default function WebHookView() {
  const [formOpen, setFormOpen] = useState(false)
  // 为空表示创建
  const [editItem, setEditItem] = useState<any>()

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: listKey,
    queryFn: (page, pageSize) => muteAlert(() => webhook.list(page, pageSize)),
  })

  const openForm = (row?: any) => {
    setEditItem(row)
    setFormOpen(true)
  }

  const handleStatus = async (row: any, status: boolean) => {
    await webhook.update(row.id, { ...fromRow(row), status })
    await queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Saved successfully'))
  }

  const handleDelete = async (id: number) => {
    await webhook.delete(id)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: 140,
      resizable: true,
      render: (_, row) => (
        <StackedCell note={row.raw && $gettext('Raw Output')} onClick={() => openForm(row)}>
          {row.name}
        </StackedCell>
      ),
    },
    {
      title: $gettext('Enabled'),
      key: 'status',
      width: 108,
      render: (_, row) => (
        <AppSwitch
          size="small"
          value={row.status}
          onChange={(status) => handleStatus(row, status)}
        />
      ),
    },
    {
      title: 'Key',
      key: 'key',
      minWidth: 200,
      render: (_, row) => (
        <Flex align="center">
          <span className="truncate font-mono" title={row.key}>
            {row.key}
          </span>
          <CopyUrl hookKey={row.key} />
        </Flex>
      ),
    },
    {
      title: $gettext('Run As User'),
      key: 'user',
      width: 116,
      ellipsis: true,
      render: (_, row) => row.user || 'root',
    },
    {
      title: $gettext('Last Call'),
      key: 'last_call_at',
      width: 180,
      className: 'tabular-nums',
      render: (_, row) =>
        neverCalled(row) ? (
          '-'
        ) : (
          <StackedCell note={`${$gettext('Call Count')} ${row.call_count}`}>
            {formatDateTime(row.last_call_at)}
          </StackedCell>
        ),
    },
    {
      title: $gettext('Creation Time'),
      key: 'created_at',
      width: 180,
      className: 'tabular-nums',
      render: (_, row) => formatDateTime(row.created_at),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 125,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => openForm(row) },
            deleteAction({ name: row.name, onClick: () => handleDelete(row.id) }),
          ]}
        />
      ),
    },
  ]

  const createButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm()}>
      {$gettext('Create WebHook')}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        {createButton}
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
          emptyAction={createButton}
        />
      )}
      <AppModal
        open={formOpen}
        onOpenChange={setFormOpen}
        title={
          editItem ? `${$gettext('Edit WebHook')} - ${editItem.name}` : $gettext('Create WebHook')
        }
      >
        <WebHookForm editItem={editItem} onClose={() => setFormOpen(false)} />
      </AppModal>
    </>
  )
}

function CopyUrl({ hookKey }: { hookKey: string }) {
  const handleCopy = () => copyText(urlOf(hookKey))

  return (
    <AppButton
      type="link"
      size="small"
      icon={<CopyOutlined />}
      title={$gettext('Copy URL')}
      aria-label={$gettext('Copy URL')}
      onClick={handleCopy}
    />
  )
}

function WebHookForm({ editItem, onClose }: { editItem?: any; onClose: () => void }) {
  const [form] = Form.useForm<Model>()

  const handleSubmit = async () => {
    const { status, ...values }: Model = form.getFieldsValue(true)
    if (editItem) await webhook.update(editItem.id, { ...values, status })
    else await webhook.create(values)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success(editItem ? $gettext('Saved successfully') : $gettext('Created successfully'))
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={editItem ? fromRow(editItem) : defaultModel()}
    >
      {editItem && (
        <Descriptions
          size="small"
          column={1}
          className="mb-4"
          items={[
            {
              key: 'url',
              label: $gettext('Access URL'),
              children: (
                <span>
                  <span className="font-mono wrap-anywhere">{urlOf(editItem.key)}</span>
                  <CopyUrl hookKey={editItem.key} />
                </span>
              ),
            },
          ]}
        />
      )}
      <FormGrid columns={2}>
        <Form.Item name="name" label={$gettext('Name')} rules={[{ required: true }]}>
          <Input placeholder={$gettext('Enter WebHook name')} />
        </Form.Item>
        <Form.Item
          name="user"
          label={$gettext('User')}
          extra={$gettext('User to run the script (default: root)')}
          rules={[{ required: !!editItem }]}
        >
          <Input />
        </Form.Item>
        <Form.Item
          name="raw"
          label={$gettext('Raw Output')}
          extra={$gettext('Return script output as raw text instead of JSON')}
        >
          <Switch />
        </Form.Item>
        {editItem && (
          <Form.Item name="status" label={$gettext('Enabled')}>
            <Switch />
          </Form.Item>
        )}
      </FormGrid>
      <Form.Item name="script" label={$gettext('Script')} rules={[{ required: true }]}>
        <CommonEditor lang="shell" height="36vh" />
      </Form.Item>
      <ModalFooter
        okText={editItem ? $gettext('Save') : $gettext('Create')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}
