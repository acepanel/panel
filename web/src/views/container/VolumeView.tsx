import { PlusOutlined } from '@ant-design/icons'
import { Button, Form, Input, Select } from 'antd'
import { useState } from 'react'

import container from '@/api/panel/container'
import type { Pair } from '@/components/common/PairInput'
import AppModal from '@/components/system/AppModal'
import BulkDeleteButton from '@/components/system/BulkDeleteButton'
import type { DataTableColumn } from '@/components/system/DataTable'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { openInFiles } from '@/utils/navigation'
import { toOptions } from '@/utils/options'
import { queryClient } from '@/utils/query'

import { useResourceList } from './hooks/useResourceList'
import LabelOptionFields from './LabelOptionFields'
import PruneButton from './PruneButton'
import ResourceTable from './ResourceTable'

const listKey = ['container', 'volumeList']

export default function VolumeView() {
  const [createOpen, setCreateOpen] = useState(false)

  const { error, refreshProps, tableProps, bulkDeleteProps, deleteAction } = useResourceList({
    queryKey: listKey,
    fetch: container.volumeList,
    remove: container.volumeRemove,
    deleteNote: $gettext('All data in the volume will be lost'),
  })

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      dataIndex: 'name',
      minWidth: 170,
      resizable: true,
      ellipsis: true,
    },
    {
      title: $gettext('Driver'),
      key: 'driver',
      dataIndex: 'driver',
      width: 110,
      resizable: true,
      ellipsis: true,
    },
    {
      title: $gettext('Scope'),
      key: 'scope',
      dataIndex: 'scope',
      width: 110,
      resizable: true,
      ellipsis: true,
    },
    {
      title: $gettext('Mount Point'),
      key: 'mount_point',
      minWidth: 280,
      resizable: true,
      ellipsis: true,
      render: (_, row) => <a onClick={() => openInFiles(row.mount_point)}>{row.mount_point}</a>,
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
      width: 100,
      render: (_, row) => <RowActions actions={[deleteAction(row.name, row.name)]} />,
    },
  ]

  const createButton = (
    <Button
      type="primary"
      icon={<PlusOutlined />}
      disabled={!!error}
      onClick={() => setCreateOpen(true)}
    >
      {$gettext('Create Volume')}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton {...refreshProps} />}>
        {createButton}
        <PruneButton
          label={$gettext('Cleanup Volumes')}
          content={$gettext(
            'This will delete all unused volumes and their data cannot be recovered. Docker 23 and later only deletes anonymous volumes.',
          )}
          countdown={5}
          disabled={!!error}
          prune={container.volumePrune}
          queryKey={listKey}
        />
        <BulkDeleteButton {...bulkDeleteProps} />
      </TableToolbar>
      <ResourceTable {...tableProps} rowKey="name" columns={columns} emptyAction={createButton} />
      <AppModal open={createOpen} onOpenChange={setCreateOpen} title={$gettext('Create Volume')}>
        <CreateForm onClose={() => setCreateOpen(false)} />
      </AppModal>
    </>
  )
}

const defaultModel = {
  name: '',
  driver: 'local',
  options: [] as Pair[],
  labels: [] as Pair[],
}

function CreateForm({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm<typeof defaultModel>()

  const handleCreate = async () => {
    const model: typeof defaultModel = form.getFieldsValue(true)
    await container.volumeCreate({
      ...model,
      labels: model.labels.filter(({ key }) => key),
      options: model.options.filter(({ key }) => key),
    })
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Created successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={defaultModel}>
      <FormGrid columns={2}>
        <Form.Item name="name" label={$gettext('Volume Name')} rules={[{ required: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name="driver" label={$gettext('Driver')}>
          <Select options={toOptions(['local'])} />
        </Form.Item>
      </FormGrid>
      <LabelOptionFields />
      <ModalFooter okText={$gettext('Create')} onOk={handleCreate} onCancel={onClose} />
    </Form>
  )
}
