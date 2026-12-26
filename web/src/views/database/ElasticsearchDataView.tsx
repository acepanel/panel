import { PlusOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Button, Form, Input, Tag, Typography } from 'antd'
import { useState, type ReactNode } from 'react'

import database from '@/api/panel/database'
import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import ModalFooter from '@/components/system/ModalFooter'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import ConfirmContent from './ConfirmContent'
import ElasticsearchDocList from './ElasticsearchDocList'
import { defaultServer, serverLabel } from './helpers'
import ServerSelect from './ServerSelect'

const healthColors: Record<string, string> = { green: 'green', yellow: 'orange', red: 'red' }

/** servers 是全部 Elasticsearch 服务器，至少有一台 */
export default function ElasticsearchDataView({ servers }: { servers: any[] }) {
  const [serverId, setServerId] = useState<number>()
  // 选中后浏览其中的文档
  const [index, setIndex] = useState('')
  const server = servers.find(({ id }) => id === serverId) ?? defaultServer(servers)

  const serverSelect = (
    <ServerSelect
      servers={servers}
      value={server.id}
      onChange={(id) => {
        setServerId(id)
        setIndex('')
      }}
    />
  )

  return index ? (
    <ElasticsearchDocList
      serverId={server.id}
      index={index}
      serverSelect={serverSelect}
      onBack={() => setIndex('')}
    />
  ) : (
    <IndexList server={server} serverSelect={serverSelect} onBrowse={setIndex} />
  )
}

interface IndexListProps {
  server: any
  serverSelect: ReactNode
  onBrowse: (index: string) => void
}

function IndexList({ server, serverSelect, onBrowse }: IndexListProps) {
  const serverId: number = server.id
  const [createOpen, setCreateOpen] = useState(false)
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['database', 'esIndices', serverId],
    queryFn: () => database.esIndices(serverId),
  })

  const handleDelete = async (name: string) => {
    await database.esIndexDelete(serverId, name)
    void queryClient.invalidateQueries({ queryKey: ['database', 'esIndices'] })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Index Name'),
      key: 'name',
      dataIndex: 'name',
      minWidth: 200,
      resizable: true,
      ellipsis: true,
      render: (name) => <Typography.Link onClick={() => onBrowse(name)}>{name}</Typography.Link>,
    },
    {
      title: $gettext('Health'),
      key: 'health',
      dataIndex: 'health',
      width: 120,
      render: (health) => <Tag color={healthColors[health]}>{health}</Tag>,
    },
    {
      title: $gettext('Documents'),
      key: 'docs_count',
      dataIndex: 'docs_count',
      width: 140,
      align: 'end',
      render: (count) => Number(count).toLocaleString(),
    },
    {
      title: $gettext('Size'),
      key: 'store_size',
      dataIndex: 'store_size',
      width: 120,
      align: 'end',
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 160,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'browse', label: $gettext('Browse'), onClick: () => onBrowse(row.name) },
            deleteAction({
              content: (
                <ConfirmContent
                  detail={`${$gettext('Documents')}: ${Number(row.docs_count).toLocaleString()}`}
                  server={serverLabel(server)}
                >
                  {$gettext('Are you sure you want to delete %{ name }?', { name: row.name })}
                </ConfirmContent>
              ),
              countdown: 5,
              onClick: () => handleDelete(row.name),
            }),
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
      onClick={() => setCreateOpen(true)}
    >
      {$gettext('Create Index')}
    </Button>
  )

  return (
    <>
      <TableToolbar
        extra={
          <>
            {serverSelect}
            <RefreshButton loading={isFetching} onClick={refetch} />
          </>
        }
      >
        {createButton}
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <DataTable
          rowKey="name"
          striped
          loading={isFetching}
          columns={columns}
          dataSource={data ?? []}
          emptyAction={createButton}
        />
      )}
      <AppModal
        size="sm"
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={$gettext('Create Index')}
      >
        <CreateIndexForm serverId={serverId} onClose={() => setCreateOpen(false)} />
      </AppModal>
    </>
  )
}

function CreateIndexForm({ serverId, onClose }: { serverId: number; onClose: () => void }) {
  const [form] = Form.useForm<{ name: string }>()

  const handleSubmit = async () => {
    await database.esIndexCreate(serverId, form.getFieldsValue().name)
    void queryClient.invalidateQueries({ queryKey: ['database', 'esIndices'] })
    message.success($gettext('Created successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ name: '' }}>
      <Form.Item name="name" label={$gettext('Index Name')} rules={[{ required: true }]}>
        <Input placeholder={$gettext('Enter index name')} />
      </Form.Item>
      <ModalFooter okText={$gettext('Create')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
