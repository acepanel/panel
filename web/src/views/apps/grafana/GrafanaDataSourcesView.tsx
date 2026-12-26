import { PlusOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Button, Flex, Form, Input, Select, Switch, Tag, Typography } from 'antd'
import { useState } from 'react'

import grafana from '@/api/apps/grafana'
import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import FormGrid from '@/components/system/FormGrid'
import LoadError from '@/components/system/LoadError'
import ModalFooter from '@/components/system/ModalFooter'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

const listKey = ['grafana', 'datasources']

const typeOptions = [
  { label: 'Prometheus', value: 'prometheus' },
  { label: 'Graphite', value: 'graphite' },
  { label: 'OpenTSDB', value: 'opentsdb' },
  { label: 'Loki', value: 'loki' },
  { label: 'Elasticsearch', value: 'elasticsearch' },
  { label: 'OpenSearch', value: 'grafana-opensearch-datasource' },
  { label: 'Tempo', value: 'tempo' },
  { label: 'Jaeger', value: 'jaeger' },
  { label: 'Zipkin', value: 'zipkin' },
  { label: 'MySQL', value: 'mysql' },
  { label: 'PostgreSQL', value: 'postgres' },
  { label: 'Microsoft SQL Server', value: 'mssql' },
  { label: 'InfluxDB', value: 'influxdb' },
  { label: 'Alertmanager', value: 'alertmanager' },
  { label: 'Pyroscope', value: 'grafana-pyroscope-datasource' },
  { label: 'TestData', value: 'testdata' },
]

const databaseTypes = ['mysql', 'postgres', 'influxdb', 'mssql']

export default function GrafanaDataSourcesView() {
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<any>()

  const { data, error, isFetching, refetch } = useQuery({
    queryKey: listKey,
    queryFn: () => muteAlert(() => grafana.datasources()),
  })

  const openModal = (row?: any) => {
    setEditing(row)
    setModalOpen(true)
  }

  const handleDelete = async (name: string) => {
    await grafana.deleteDatasource(name)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      dataIndex: 'name',
      minWidth: 180,
      render: (name, row) => (
        <Flex align="center" gap="small">
          <a className="min-w-0 truncate" title={name} onClick={() => openModal(row)}>
            {name}
          </a>
          {row.isDefault && <Tag>{$gettext('Default')}</Tag>}
        </Flex>
      ),
    },
    {
      title: $gettext('Type'),
      key: 'type',
      dataIndex: 'type',
      width: 180,
      ellipsis: true,
      render: (type) => typeOptions.find(({ value }) => value === type)?.label ?? type,
    },
    {
      title: 'URL',
      key: 'url',
      dataIndex: 'url',
      minWidth: 200,
      render: (url) => (
        <Typography.Text copyable ellipsis={{ tooltip: url }}>
          {url}
        </Typography.Text>
      ),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 160,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => openModal(row) },
            deleteAction({ name: row.name, onClick: () => handleDelete(row.name) }),
          ]}
        />
      ),
    },
  ]

  const addButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => openModal()}>
      {$gettext('Add Data Source')}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={isFetching} onClick={() => refetch()} />}>
        {addButton}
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
          emptyAction={addButton}
        />
      )}
      <AppModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        size="sm"
        title={
          editing
            ? `${$gettext('Edit Data Source')} - ${editing.name}`
            : $gettext('Add Data Source')
        }
      >
        <DataSourceForm datasource={editing} onClose={() => setModalOpen(false)} />
      </AppModal>
    </>
  )
}

const defaultModel = () => ({
  name: '',
  type: 'prometheus',
  url: 'http://127.0.0.1:9090',
  access: 'proxy',
  is_default: false,
  database: '',
  user: '',
  password: '',
})

type Model = ReturnType<typeof defaultModel>

const fromRow = (row: any): Model => ({
  name: row.name,
  type: row.type,
  url: row.url,
  access: row.access || 'proxy',
  is_default: row.isDefault || false,
  database: row.database || '',
  user: row.user || '',
  password: '',
})

interface DataSourceFormProps {
  /** 编辑时传入的列表行 */
  datasource?: any
  onClose: () => void
}

function DataSourceForm({ datasource, onClose }: DataSourceFormProps) {
  const [form] = Form.useForm<Model>()

  const handleSubmit = async () => {
    const values: Model = form.getFieldsValue(true)
    await (datasource
      ? grafana.updateDatasource(datasource.name, values)
      : grafana.createDatasource(values))
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success(datasource ? $gettext('Saved successfully') : $gettext('Added successfully'))
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={datasource ? fromRow(datasource) : defaultModel()}
    >
      <FormGrid columns={2}>
        <Form.Item name="name" label={$gettext('Name')} rules={[{ required: true }]}>
          <Input placeholder={$gettext('e.g. Prometheus')} />
        </Form.Item>
        <Form.Item name="type" label={$gettext('Type')}>
          <Select options={typeOptions} />
        </Form.Item>
        <Form.Item name="url" label="URL" className="col-span-full" rules={[{ required: true }]}>
          <Input placeholder="http://127.0.0.1:9090" />
        </Form.Item>
        <Form.Item name="access" label={$gettext('Access')}>
          <Select
            options={[
              { label: $gettext('Server (Proxy)'), value: 'proxy' },
              { label: $gettext('Browser (Direct)'), value: 'direct' },
            ]}
          />
        </Form.Item>
        <Form.Item name="is_default" label={$gettext('Default')}>
          <Switch />
        </Form.Item>
        <DatabaseFields editing={!!datasource} />
      </FormGrid>
      <ModalFooter okText={$gettext('Save and Restart')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}

function DatabaseFields({ editing }: { editing: boolean }) {
  const type = Form.useWatch('type')
  if (!databaseTypes.includes(type)) return null

  return (
    <>
      <Form.Item name="database" label={$gettext('Database')}>
        <Input />
      </Form.Item>
      <Form.Item name="user" label={$gettext('User')}>
        <Input autoComplete="off" />
      </Form.Item>
      <Form.Item name="password" label={$gettext('Password')} className="col-span-full">
        <Input.Password
          autoComplete="new-password"
          placeholder={editing ? $gettext('Leave empty to keep unchanged') : undefined}
        />
      </Form.Item>
    </>
  )
}
