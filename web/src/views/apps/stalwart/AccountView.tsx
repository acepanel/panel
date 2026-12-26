import { PlusOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Button, Form, Input, InputNumber, Select, Space } from 'antd'
import { useState } from 'react'

import stalwart from '@/api/apps/stalwart'
import ListInput from '@/components/common/ListInput'
import PasswordInput from '@/components/common/PasswordInput'
import TagList from '@/components/common/TagList'
import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import FormGrid from '@/components/system/FormGrid'
import LoadError from '@/components/system/LoadError'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { formatDateTime, generateRandomString } from '@/utils/common'
import { message } from '@/utils/feedback'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

const MB = 1024 * 1024

const listKey = ['stalwart', 'accounts']

export default function AccountView() {
  const [domainId, setDomainId] = useState<string>()
  const [keyword, setKeyword] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [current, setCurrent] = useState<any>(null)
  // 连续添加时沿用上次的域名
  const [addDomainId, setAddDomainId] = useState<string>()

  const domains = useQuery({
    queryKey: ['stalwart', 'domains', 1, 10000],
    queryFn: () => muteAlert(() => stalwart.domains(1, 10000)),
  })
  const domainOptions = domains.data?.items.map((domain: any) => ({
    label: domain.name,
    value: domain.id,
  }))

  const { items, loading, pagination, refresh, ...accounts } = usePagedTable({
    queryKey: [...listKey, domainId, keyword],
    queryFn: (page, pageSize) =>
      muteAlert(() => stalwart.accounts(page, pageSize, domainId ?? '', keyword)),
  })
  const error = domains.error ?? accounts.error

  const handleRefresh = () => Promise.all([domains.error && domains.refetch(), refresh()])

  const handleEdit = (row: any) => {
    setCurrent(row)
    setEditOpen(true)
  }

  const handlePassword = (row: any) => {
    setCurrent(row)
    setPasswordOpen(true)
  }

  const handleDelete = async (id: string) => {
    await stalwart.accountDelete(id)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Email'),
      key: 'email',
      dataIndex: 'email',
      minWidth: 200,
      resizable: true,
      ellipsis: true,
      render: (email, row) => <a onClick={() => handleEdit(row)}>{email}</a>,
    },
    {
      title: $gettext('Description'),
      key: 'description',
      minWidth: 140,
      resizable: true,
      ellipsis: true,
      render: (_, row) => row.description || '-',
    },
    {
      title: $gettext('Quota'),
      key: 'quota',
      width: 180,
      ellipsis: true,
      render: (_, row) =>
        `${formatBytes(row.used)} / ${row.quota ? formatBytes(row.quota) : $gettext('Unlimited')}`,
    },
    {
      title: $gettext('Aliases'),
      key: 'aliases',
      minWidth: 200,
      resizable: true,
      render: (_, row) => <TagList items={row.aliases} />,
    },
    {
      title: $gettext('Created At'),
      key: 'created_at',
      width: 180,
      ellipsis: true,
      render: (_, row) => formatDateTime(row.created_at),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 260,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => handleEdit(row) },
            {
              key: 'password',
              label: $gettext('Change Password'),
              onClick: () => handlePassword(row),
            },
            deleteAction({
              content: $gettext(
                'Are you sure you want to delete mailbox %{ email }? All of its mail will be deleted.',
                { email: row.email },
              ),
              countdown: 5,
              onClick: () => handleDelete(row.id),
            }),
          ]}
        />
      ),
    },
  ]

  const addButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => setAddOpen(true)}>
      {$gettext('Add Mailbox')}
    </Button>
  )

  const renderAddForm = () => {
    if (!domainOptions) {
      return <LoadState error={domains.error} onRetry={domains.refetch} />
    }
    return (
      <AddForm
        domainOptions={domainOptions}
        domainId={addDomainId ?? domainOptions[0]?.value}
        onAdded={setAddDomainId}
        onClose={() => setAddOpen(false)}
      />
    )
  }

  return (
    <>
      <TableToolbar
        extra={
          <>
            <Select
              allowClear
              showSearch={{ optionFilterProp: 'label' }}
              className="md:w-60"
              placeholder={$gettext('All domains')}
              value={domainId}
              options={domainOptions}
              onChange={setDomainId}
            />
            <SearchInput onSearch={setKeyword} />
            <RefreshButton loading={loading} onClick={handleRefresh} />
          </>
        }
      >
        {addButton}
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={handleRefresh} />
      ) : (
        <DataTable
          rowKey="id"
          striped
          loading={loading}
          columns={columns}
          dataSource={items}
          pagination={pagination}
          emptyAction={!keyword && !domainId && addButton}
        />
      )}
      <AppModal open={addOpen} onOpenChange={setAddOpen} title={$gettext('Add Mailbox')}>
        {renderAddForm()}
      </AppModal>
      <AppModal
        open={editOpen}
        onOpenChange={setEditOpen}
        title={`${$gettext('Edit Mailbox')} - ${current?.email}`}
      >
        <EditForm account={current} onClose={() => setEditOpen(false)} />
      </AppModal>
      <AppModal
        size="sm"
        open={passwordOpen}
        onOpenChange={setPasswordOpen}
        title={`${$gettext('Change Password')} - ${current?.email}`}
      >
        <PasswordForm account={current} onClose={() => setPasswordOpen(false)} />
      </AppModal>
    </>
  )
}

interface MailboxModel {
  description: string
  /** MB，0 为不限 */
  quota: number | null
  aliases: string[]
}

const toPayload = ({ description, quota, aliases }: MailboxModel) => ({
  description,
  quota: (quota ?? 0) * MB,
  aliases: aliases.map((alias) => alias.trim()).filter(Boolean),
})

interface AddModel extends MailboxModel {
  name: string
  domain_id?: string
  password: string
}

interface AddFormProps {
  domainOptions: { label: string; value: string }[]
  /** 默认选中的域名 */
  domainId?: string
  onAdded: (domainId?: string) => void
  onClose: () => void
}

function AddForm({ domainOptions, domainId, onAdded, onClose }: AddFormProps) {
  const [form] = Form.useForm<AddModel>()

  const handleSubmit = async () => {
    const values: AddModel = form.getFieldsValue(true)
    const { name, domain_id, password } = values
    await stalwart.accountCreate({ name, domain_id, password, ...toPayload(values) })
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Added successfully'))
    onAdded(domain_id)
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{
        name: '',
        domain_id: domainId,
        password: generateRandomString(16),
        description: '',
        quota: 0,
        aliases: [],
      }}
    >
      <Form.Item required label={$gettext('Username')} htmlFor="name">
        <Space.Compact block>
          <Form.Item name="name" noStyle rules={[{ required: true }]}>
            <Input autoComplete="off" placeholder="user" />
          </Form.Item>
          <Space.Addon>@</Space.Addon>
          <Form.Item name="domain_id" noStyle rules={[{ required: true }]}>
            <Select
              className="w-40 shrink-0 md:w-60"
              showSearch={{ optionFilterProp: 'label' }}
              placeholder={$gettext('Select domain')}
              options={domainOptions}
            />
          </Form.Item>
        </Space.Compact>
      </Form.Item>
      <Form.Item name="password" label={$gettext('Password')} rules={[{ required: true }]}>
        <PasswordInput
          placeholder={$gettext(
            'It is recommended to use the generator to generate a random password',
          )}
        />
      </Form.Item>
      <MailboxFields />
      <ModalFooter okText={$gettext('Add')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}

function EditForm({ account, onClose }: { account: any; onClose: () => void }) {
  const [form] = Form.useForm<MailboxModel>()

  const handleSubmit = async () => {
    await stalwart.accountUpdate(account.id, toPayload(form.getFieldsValue(true)))
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Saved successfully'))
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{
        description: account.description,
        quota: Math.round(account.quota / MB),
        aliases: account.aliases,
      }}
    >
      <MailboxFields />
      <ModalFooter onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}

function MailboxFields() {
  return (
    <>
      <FormGrid columns={2}>
        <Form.Item name="description" label={$gettext('Description')}>
          <Input placeholder={$gettext('Optional')} />
        </Form.Item>
        <Form.Item name="quota" label={$gettext('Quota')}>
          <InputNumber className="w-full" min={0} step={1024} suffix="MB" />
        </Form.Item>
      </FormGrid>
      <Form.Item
        name="aliases"
        label={$gettext('Aliases')}
        extra={$gettext(
          'Quota 0 means unlimited. Aliases must be full addresses under a domain managed here.',
        )}
      >
        <ListInput placeholder="alias@example.com" />
      </Form.Item>
    </>
  )
}

function PasswordForm({ account, onClose }: { account: any; onClose: () => void }) {
  const [form] = Form.useForm<{ password: string }>()

  const handleSubmit = async () => {
    await stalwart.accountPassword(account.id, form.getFieldsValue(true).password)
    message.success($gettext('Saved successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ password: generateRandomString(16) }}>
      <Form.Item
        name="password"
        label={$gettext('Password')}
        rules={[{ required: true }]}
        extra={$gettext(
          'Changing the password signs out all clients and removes app passwords of this mailbox.',
        )}
      >
        <PasswordInput
          placeholder={$gettext(
            'It is recommended to use the generator to generate a random password',
          )}
        />
      </Form.Item>
      <ModalFooter onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
