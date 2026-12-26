import { PlusOutlined } from '@ant-design/icons'
import { Alert, Button, Descriptions, Flex, Form, Tag, Typography } from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'

import user from '@/api/panel/user'
import DateTimePicker from '@/components/common/DateTimePicker'
import ListInput from '@/components/common/ListInput'
import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import ModalFooter from '@/components/system/ModalFooter'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { useResponsive } from '@/hooks/useResponsive'
import { formatDateTime } from '@/utils/common'
import { message, modal } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

const listKey = ['user', 'tokenList']

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: any
}

export default function TokenModal({ open, onOpenChange, item }: Props) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={`${$gettext('Access Tokens')} - ${item?.username}`}
    >
      <Content id={item?.id} />
    </AppModal>
  )
}

function Content({ id }: { id: number }) {
  const { isMobile } = useResponsive()
  const [formOpen, setFormOpen] = useState(false)
  // 空表示创建
  const [editItem, setEditItem] = useState<any>()

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: [...listKey, id],
    queryFn: (page, pageSize) => muteAlert(() => user.tokenList(id, page, pageSize)),
  })

  const openForm = (item?: any) => {
    setEditItem(item)
    setFormOpen(true)
  }

  const handleDelete = async (tokenId: number) => {
    await user.tokenDelete(tokenId)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Token ID'),
      key: 'id',
      dataIndex: 'id',
      width: 110,
    },
    {
      title: $gettext('Expiration Time'),
      key: 'expired_at',
      width: isMobile ? 180 : 250,
      render: (_, row) => (
        <Flex wrap align="center" gap="small">
          {formatDateTime(row.expired_at)}
          {dayjs().isAfter(row.expired_at) && <Tag color="error">{$gettext('Expired')}</Tag>}
        </Flex>
      ),
    },
    {
      title: $gettext('IP White List'),
      key: 'ips',
      minWidth: 160,
      ellipsis: true,
      render: (_, row) => (row.ips?.length > 0 ? row.ips.join(', ') : $gettext('Unlimited')),
    },
    {
      title: $gettext('Creation Time'),
      key: 'created_at',
      width: 180,
      ellipsis: true,
      render: (_, row) => formatDateTime(row.created_at),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 140,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => openForm(row) },
            deleteAction({
              name: `${$gettext('Token ID')} ${row.id}`,
              onClick: () => handleDelete(row.id),
            }),
          ]}
        />
      ),
    },
  ]

  return (
    <>
      <TableToolbar>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => openForm()}>
          {$gettext('Create Access Token')}
        </Button>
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
        />
      )}
      <AppModal
        open={formOpen}
        onOpenChange={setFormOpen}
        size="sm"
        title={
          editItem ? `${$gettext('Edit Token')} - ${editItem.id}` : $gettext('Create Access Token')
        }
      >
        <TokenForm userId={id} editItem={editItem} onClose={() => setFormOpen(false)} />
      </AppModal>
    </>
  )
}

interface TokenFormProps {
  userId: number
  editItem?: any
  onClose: () => void
}

function TokenForm({ userId, editItem, onClose }: TokenFormProps) {
  const [form] = Form.useForm<{ ips: string[]; expired_at: number }>()
  const [initial] = useState(() => ({
    ips: editItem?.ips ?? [],
    expired_at: (editItem ? dayjs(editItem.expired_at) : dayjs().add(365, 'day')).valueOf(),
  }))

  const handleSubmit = async () => {
    const { ips: rows, expired_at } = form.getFieldsValue(true)
    const ips = rows.filter(Boolean)
    if (editItem) {
      await user.tokenUpdate(editItem.id, ips, expired_at)
      message.success($gettext('Saved successfully'))
    } else {
      showToken(await user.tokenCreate(userId, ips, expired_at))
    }
    void queryClient.invalidateQueries({ queryKey: listKey })
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={initial}>
      <Form.Item name="ips" label={$gettext('IP White List')}>
        <ListInput placeholder="127.0.0.1" />
      </Form.Item>
      <Form.Item name="expired_at" label={$gettext('Expiration Time')} rules={[{ required: true }]}>
        <DateTimePicker
          className="w-full"
          placeholder={$gettext('Please select the expiration time')}
        />
      </Form.Item>
      <ModalFooter
        okText={editItem ? $gettext('Save') : $gettext('Create')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

function showToken({ id, token }: { id: number; token: string }) {
  modal.success({
    title: $gettext('Created successfully'),
    width: '32.5rem',
    centered: true,
    keyboard: false,
    okText: $gettext('Close'),
    content: (
      <Flex vertical gap="medium">
        <Alert
          showIcon
          type="warning"
          title={$gettext(
            'Token is only displayed once, please save it before closing the dialog.',
          )}
        />
        <Descriptions
          size="small"
          column={1}
          items={[
            {
              key: 'id',
              label: $gettext('Token ID'),
              children: <Typography.Text copyable>{String(id)}</Typography.Text>,
            },
            {
              key: 'token',
              label: $gettext('Access token'),
              children: (
                <Typography.Text copyable className="font-mono break-all">
                  {token}
                </Typography.Text>
              ),
            },
          ]}
        />
      </Flex>
    ),
  })
}
