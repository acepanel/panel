import { PlusOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Button, Flex, Form, Input, Tag } from 'antd'
import { useState } from 'react'

import stalwart from '@/api/apps/stalwart'
import SuggestInput from '@/components/common/SuggestInput'
import TagList from '@/components/common/TagList'
import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import ModalFooter from '@/components/system/ModalFooter'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import DNSRecords from './DNSRecords'

export default function DomainView() {
  const [addOpen, setAddOpen] = useState(false)
  const [catchAllOpen, setCatchAllOpen] = useState(false)
  const [dnsOpen, setDnsOpen] = useState(false)
  const [current, setCurrent] = useState<any>(null)
  const [dnsAccount, setDnsAccount] = useState<number>()

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: ['stalwart', 'domains'],
    queryFn: (page, pageSize) => muteAlert(() => stalwart.domains(page, pageSize)),
  })

  const handleDNS = (row: any) => {
    setCurrent(row)
    setDnsOpen(true)
  }

  // 域名添加后还要发布解析记录才能收发邮件
  const handleAdded = async (name: string) => {
    setAddOpen(false)
    const { items } = await stalwart.domains(1, 10000)
    const added = items.find((item: any) => item.name === name.toLowerCase())
    if (added) handleDNS(added)
  }

  const handleCatchAll = (row: any) => {
    setCurrent(row)
    setCatchAllOpen(true)
  }

  const handleDelete = async (id: string) => {
    await stalwart.domainDelete(id)
    // 概览中的域名数与缺失主机名随之变化
    void queryClient.invalidateQueries({ queryKey: ['stalwart'] })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Domain'),
      key: 'name',
      minWidth: 220,
      resizable: true,
      render: (_, row) => (
        <Flex align="center" gap="small">
          <a className="min-w-0 truncate" title={row.name} onClick={() => handleDNS(row)}>
            {row.name}
          </a>
          {row.is_default && <Tag>{$gettext('Default')}</Tag>}
        </Flex>
      ),
    },
    {
      title: $gettext('Catch-all Address'),
      key: 'catch_all',
      minWidth: 200,
      resizable: true,
      ellipsis: true,
      render: (_, row) => row.catch_all || '-',
    },
    {
      title: $gettext('Alias Domains'),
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
            { key: 'dns', label: $gettext('DNS Records'), onClick: () => handleDNS(row) },
            { key: 'catch-all', label: $gettext('Catch-all'), onClick: () => handleCatchAll(row) },
            !row.is_default &&
              deleteAction({
                content: $gettext(
                  'Are you sure you want to delete domain %{ name }? All mailboxes under this domain and their mail will be deleted as well.',
                  { name: row.name },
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
      {$gettext('Add Domain')}
    </Button>
  )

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
      <AppModal size="sm" open={addOpen} onOpenChange={setAddOpen} title={$gettext('Add Domain')}>
        <AddForm onAdded={handleAdded} onClose={() => setAddOpen(false)} />
      </AppModal>
      <AppModal
        size="sm"
        open={catchAllOpen}
        onOpenChange={setCatchAllOpen}
        title={`${$gettext('Catch-all Address')} - ${current?.name}`}
      >
        <CatchAllForm domain={current} onClose={() => setCatchAllOpen(false)} />
      </AppModal>
      <AppModal
        size="lg"
        open={dnsOpen}
        onOpenChange={setDnsOpen}
        mask={{ closable: true }}
        title={`${$gettext('DNS Records')} - ${current?.name}`}
      >
        <DNSRecords domain={current} account={dnsAccount} onAccountChange={setDnsAccount} />
      </AppModal>
    </>
  )
}

interface AddFormProps {
  onAdded: (name: string) => Promise<void>
  onClose: () => void
}

function AddForm({ onAdded, onClose }: AddFormProps) {
  const [form] = Form.useForm<{ name: string }>()

  const handleSubmit = async () => {
    const { name } = form.getFieldsValue(true)
    await stalwart.domainCreate(name)
    void queryClient.invalidateQueries({ queryKey: ['stalwart'] })
    message.success($gettext('Added successfully'))
    await onAdded(name)
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ name: '' }}>
      <Form.Item
        name="name"
        label={$gettext('Domain')}
        rules={[{ required: true }]}
        extra={$gettext(
          'DKIM keys are generated automatically. After adding, open DNS Records to publish the MX, SPF, DKIM and DMARC records.',
        )}
      >
        <Input placeholder="example.com" />
      </Form.Item>
      <ModalFooter okText={$gettext('Add')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}

function CatchAllForm({ domain, onClose }: { domain: any; onClose: () => void }) {
  const [form] = Form.useForm<{ address: string }>()
  const { data: accounts } = useQuery({
    queryKey: ['stalwart', 'accounts', 'all', domain.id],
    queryFn: () => stalwart.accounts(1, 10000, domain.id, ''),
  })

  const handleSubmit = async () => {
    await stalwart.domainCatchAll(domain.id, form.getFieldsValue(true).address)
    void queryClient.invalidateQueries({ queryKey: ['stalwart', 'domains'] })
    message.success($gettext('Saved successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ address: domain.catch_all }}>
      <Form.Item
        name="address"
        label={$gettext('Mailbox')}
        extra={$gettext(
          'Mail sent to addresses that do not exist under %{ domain } will be delivered to this mailbox. Leave empty to disable.',
          { domain: domain.name },
        )}
      >
        <SuggestInput
          filter
          allowClear
          placeholder={`postmaster@${domain.name}`}
          options={(accounts?.items ?? []).map(({ email }: any) => ({ value: email }))}
        />
      </Form.Item>
      <ModalFooter onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
