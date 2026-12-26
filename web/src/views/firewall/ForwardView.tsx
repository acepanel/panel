import { PlusOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useState } from 'react'

import firewall from '@/api/panel/firewall'
import BulkDeleteButton from '@/components/system/BulkDeleteButton'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import TableToolbar from '@/components/system/TableToolbar'
import { wrapIPv6 } from '@/utils/common'
import { $gettext } from '@/utils/gettext'

import CreateForwardModal from './CreateForwardModal'
import { useRuleTable } from './hooks/useRuleTable'
import { AddressText } from './shared'

const nameOf = ({ port, protocol, target_ip, target_port }: any) =>
  `${port}/${protocol} → ${wrapIPv6(target_ip)}:${target_port}`

export default function ForwardView() {
  const [createOpen, setCreateOpen] = useState(false)
  const createButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
      {$gettext('Create Forwarding')}
    </Button>
  )
  const { tableProps, bulkDeleteProps, loading, error, refresh, protocolColumn, actionColumn } =
    useRuleTable({
      queryKey: ['firewall', 'forwards'],
      list: (page, pageSize) => firewall.forwards(page, pageSize),
      remove: (rule) => firewall.deleteForward(rule),
      nameOf,
      createButton,
    })

  const columns: DataTableColumn<any>[] = [
    { title: $gettext('Source Port'), key: 'port', dataIndex: 'port', width: 120 },
    {
      title: $gettext('Target IP'),
      key: 'target_ip',
      minWidth: 160,
      render: (_, row) => <AddressText>{row.target_ip}</AddressText>,
    },
    { title: $gettext('Target Port'), key: 'target_port', dataIndex: 'target_port', width: 140 },
    protocolColumn,
    actionColumn,
  ]

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        {createButton}
        <BulkDeleteButton {...bulkDeleteProps} />
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable {...tableProps} columns={columns} />
      )}
      <CreateForwardModal open={createOpen} onOpenChange={setCreateOpen} />
    </>
  )
}
