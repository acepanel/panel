import { PlusOutlined } from '@ant-design/icons'
import { Button, Form, Input } from 'antd'
import { useState } from 'react'

import s3fs from '@/api/apps/s3fs'
import PathPicker from '@/components/common/PathPicker'
import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import FormGrid from '@/components/system/FormGrid'
import LoadError from '@/components/system/LoadError'
import ModalFooter from '@/components/system/ModalFooter'
import PageContainer from '@/components/system/PageContainer'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { openInFiles } from '@/utils/navigation'
import { queryClient } from '@/utils/query'

const listKey = ['s3fs', 'mounts']

export default function IndexView() {
  const [addOpen, setAddOpen] = useState(false)

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: listKey,
    queryFn: (page, pageSize) => muteAlert(() => s3fs.mounts(page, pageSize)),
  })

  const handleDelete = async (id: number) => {
    await s3fs.delete(id)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Mount Path'),
      key: 'path',
      dataIndex: 'path',
      minWidth: 180,
      resizable: true,
      ellipsis: true,
      render: (path) => <a onClick={() => openInFiles(path)}>{path}</a>,
    },
    {
      title: 'Bucket',
      key: 'bucket',
      dataIndex: 'bucket',
      minWidth: 150,
      resizable: true,
      ellipsis: true,
    },
    {
      title: $gettext('Endpoint'),
      key: 'url',
      dataIndex: 'url',
      minWidth: 260,
      resizable: true,
      ellipsis: true,
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 120,
      render: (_, row) => (
        <RowActions
          actions={[
            {
              key: 'unmount',
              label: $gettext('Unmount'),
              danger: true,
              confirm: {
                content: $gettext('Are you sure you want to delete mount %{ path }?', {
                  path: row.path,
                }),
                okText: $gettext('Unmount'),
              },
              onClick: () => handleDelete(row.id),
            },
          ]}
        />
      ),
    },
  ]

  const addButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => setAddOpen(true)}>
      {$gettext('Add Mount')}
    </Button>
  )

  return (
    <PageContainer showFooter>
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
      <AppModal open={addOpen} onOpenChange={setAddOpen} title={$gettext('Add Mount')}>
        <AddForm onClose={() => setAddOpen(false)} />
      </AppModal>
    </PageContainer>
  )
}

function AddForm({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm()

  const handleSubmit = async () => {
    await s3fs.add(form.getFieldsValue(true))
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Added successfully'))
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{ ak: '', sk: '', bucket: '', url: '', path: '' }}
    >
      <Form.Item name="bucket" label="Bucket" rules={[{ required: true }]}>
        <Input placeholder={$gettext('Enter Bucket name (COS format: xxxx-ID)')} />
      </Form.Item>
      <Form.Item
        name="url"
        label={$gettext('Region Endpoint')}
        rules={[{ required: true }, { type: 'url' }]}
        extra={$gettext(
          'Enter complete URL of region endpoint (e.g., https://oss-cn-beijing.aliyuncs.com)',
        )}
      >
        <Input placeholder="https://oss-cn-beijing.aliyuncs.com" />
      </Form.Item>
      <FormGrid columns={2}>
        <Form.Item name="ak" label="AK" rules={[{ required: true }]}>
          <Input autoComplete="off" placeholder={$gettext('Enter AK key')} />
        </Form.Item>
        <Form.Item name="sk" label="SK" rules={[{ required: true }]}>
          <Input.Password autoComplete="new-password" placeholder={$gettext('Enter SK key')} />
        </Form.Item>
      </FormGrid>
      <Form.Item name="path" label={$gettext('Mount Directory')} rules={[{ required: true }]}>
        <PathPicker
          dir
          fallback="/mnt"
          placeholder={$gettext('Enter mount directory (e.g., /oss)')}
        />
      </Form.Item>
      <ModalFooter okText={$gettext('Mount')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
