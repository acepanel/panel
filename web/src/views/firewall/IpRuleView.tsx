import { PlusOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useState } from 'react'

import firewall from '@/api/panel/firewall'
import BulkDeleteButton from '@/components/system/BulkDeleteButton'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import CreateIpModal from './CreateIpModal'
import { useRuleTable } from './hooks/useRuleTable'
import { AddressText, strategyText, StrategyCell } from './shared'

const listKey = ['firewall', 'ipRules']

/** 没有修改接口，先加新规则再删旧规则，删除失败时恢复原样 */
async function replaceStrategy(rule: any, strategy: string) {
  const replacement = { ...rule, strategy }
  await firewall.createIpRule(replacement)
  try {
    await firewall.deleteIpRule(rule)
  } catch (error) {
    await firewall.deleteIpRule(replacement)
    await firewall.createIpRule(rule)
    throw error
  }
}

export default function IpRuleView() {
  const [createOpen, setCreateOpen] = useState(false)
  const createButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
      {$gettext('Create Rule')}
    </Button>
  )
  const {
    tableProps,
    bulkDeleteProps,
    loading,
    error,
    refresh,
    handleSearch,
    protocolColumn,
    directionColumn,
    actionColumn,
  } = useRuleTable({
    queryKey: listKey,
    list: (page, pageSize) => firewall.ipRules(page, pageSize),
    remove: (rule) => firewall.deleteIpRule(rule),
    nameOf: (rule) => `${rule.address} ${strategyText(rule.strategy)}`,
    match: (rule, keyword) => rule.address.includes(keyword),
    createButton,
  })

  const handleStrategy = async (rule: any, strategy: string) => {
    try {
      await replaceStrategy(rule, strategy)
      message.success($gettext('Saved successfully'))
    } finally {
      await queryClient.invalidateQueries({ queryKey: listKey })
    }
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('IP Address'),
      key: 'address',
      minWidth: 160,
      render: (_, row) => <AddressText>{row.address}</AddressText>,
    },
    {
      title: $gettext('Strategy'),
      key: 'strategy',
      width: 120,
      render: (_, row) => (
        <StrategyCell
          name={row.address}
          rule={row}
          range={[1, 65535]}
          onChange={(strategy) => handleStrategy(row, strategy)}
        />
      ),
    },
    directionColumn,
    protocolColumn,
    actionColumn,
  ]

  return (
    <>
      <TableToolbar
        extra={
          <>
            <SearchInput placeholder={$gettext('Search IP')} onSearch={handleSearch} />
            <RefreshButton loading={loading} onClick={refresh} />
          </>
        }
      >
        {createButton}
        <BulkDeleteButton {...bulkDeleteProps} />
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable {...tableProps} columns={columns} />
      )}
      <CreateIpModal open={createOpen} onOpenChange={setCreateOpen} />
    </>
  )
}
