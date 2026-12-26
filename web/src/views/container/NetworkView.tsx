import { PlusOutlined } from '@ant-design/icons'
import { Button, Form, Input, Select, Switch } from 'antd'
import { useState } from 'react'

import container from '@/api/panel/container'
import type { Pair } from '@/components/common/PairInput'
import TagList from '@/components/common/TagList'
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
import { toOptions } from '@/utils/options'
import { queryClient } from '@/utils/query'

import { useResourceList } from './hooks/useResourceList'
import LabelOptionFields from './LabelOptionFields'
import PruneButton from './PruneButton'
import ResourceTable from './ResourceTable'

const listKey = ['container', 'networkList']

/** Docker 内置的和面板自身使用的网络，不能删除 */
const isProtected = (row: any) => ['bridge', 'host', 'none', 'acepanel-network'].includes(row.name)

const addresses = (row: any, field: 'subnet' | 'gateway'): string[] =>
  row.ipam.config.map((item: any) => item[field]).filter(Boolean)

export default function NetworkView() {
  const [createOpen, setCreateOpen] = useState(false)

  const { error, refreshProps, tableProps, bulkDeleteProps, deleteAction } = useResourceList({
    queryKey: listKey,
    fetch: container.networkList,
    remove: container.networkRemove,
  })

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      dataIndex: 'name',
      minWidth: 150,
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
      title: $gettext('Subnet'),
      key: 'subnet',
      minWidth: 160,
      resizable: true,
      render: (_, row) => <TagList items={addresses(row, 'subnet')} />,
    },
    {
      title: $gettext('Gateway'),
      key: 'gateway',
      minWidth: 140,
      resizable: true,
      render: (_, row) => <TagList items={addresses(row, 'gateway')} />,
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
      render: (_, row) => (
        <RowActions actions={[!isProtected(row) && deleteAction(row.id, row.name)]} />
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
      {$gettext('Create Network')}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton {...refreshProps} />}>
        {createButton}
        <PruneButton
          label={$gettext('Cleanup Networks')}
          content={$gettext('This will delete all unused networks')}
          disabled={!!error}
          prune={container.networkPrune}
          queryKey={listKey}
        />
        <BulkDeleteButton {...bulkDeleteProps} />
      </TableToolbar>
      <ResourceTable
        {...tableProps}
        rowKey="id"
        columns={columns}
        rowSelection={{
          ...tableProps.rowSelection,
          getCheckboxProps: (row) => ({ disabled: isProtected(row) }),
        }}
        emptyAction={createButton}
      />
      <AppModal open={createOpen} onOpenChange={setCreateOpen} title={$gettext('Create Network')}>
        <CreateForm onClose={() => setCreateOpen(false)} />
      </AppModal>
    </>
  )
}

const defaultModel = {
  name: '',
  driver: 'bridge',
  // Docker 要求至少启用一种协议
  ipv4: { enabled: true, subnet: '', gateway: '', ip_range: '' },
  ipv6: { enabled: false, subnet: '', gateway: '', ip_range: '' },
  options: [] as Pair[],
  labels: [] as Pair[],
}

function CreateForm({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm<typeof defaultModel>()

  const handleCreate = async () => {
    const model: typeof defaultModel = form.getFieldsValue(true)
    await container.networkCreate({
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
        <Form.Item name="name" label={$gettext('Network Name')} rules={[{ required: true }]}>
          <Input />
        </Form.Item>
        <Form.Item name="driver" label={$gettext('Driver')}>
          <Select options={toOptions(['bridge', 'host', 'overlay', 'macvlan', 'ipvlan', 'none'])} />
        </Form.Item>
      </FormGrid>
      <AddressFields
        family="ipv4"
        label={$gettext('IPv4')}
        subnet={$gettext('172.16.10.0/24')}
        gateway={$gettext('172.16.10.254')}
        range={$gettext('172.16.10.0/24')}
      />
      <AddressFields
        family="ipv6"
        label={$gettext('IPv6')}
        subnet={$gettext('2408:400e::/48')}
        gateway={$gettext('2408:400e::1')}
        range={$gettext('2408:400e::/64')}
      />
      <LabelOptionFields />
      <ModalFooter okText={$gettext('Create')} onOk={handleCreate} onCancel={onClose} />
    </Form>
  )
}

interface AddressFieldsProps {
  family: 'ipv4' | 'ipv6'
  label: string
  /** 以下为各字段的示例值 */
  subnet: string
  gateway: string
  range: string
}

/** 一种协议一行，启用后才显示地址 */
function AddressFields({ family, label, subnet, gateway, range }: AddressFieldsProps) {
  const enabled = Form.useWatch([family, 'enabled'])

  return (
    <div className="grid gap-x-6 md:grid-cols-[4rem_1fr_1fr_1fr]">
      <Form.Item name={[family, 'enabled']} label={label}>
        <Switch />
      </Form.Item>
      {enabled && (
        <>
          <Form.Item name={[family, 'subnet']} label={$gettext('Subnet')}>
            <Input placeholder={subnet} />
          </Form.Item>
          <Form.Item name={[family, 'gateway']} label={$gettext('Gateway')}>
            <Input placeholder={gateway} />
          </Form.Item>
          <Form.Item name={[family, 'ip_range']} label={$gettext('IP Range')}>
            <Input placeholder={range} />
          </Form.Item>
        </>
      )}
    </div>
  )
}
