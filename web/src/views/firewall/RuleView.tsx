import { PlusOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Badge, Button, Flex, Popover, Spin, Tag, Typography, Upload } from 'antd'
import { useState } from 'react'

import firewall from '@/api/panel/firewall'
import AppButton from '@/components/system/AppButton'
import BulkDeleteButton from '@/components/system/BulkDeleteButton'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import CreateModal from './CreateModal'
import { useRuleTable } from './hooks/useRuleTable'
import { AddressText, ruleKey, strategyText, StrategyCell, type PortRange } from './shared'

const listKey = ['firewall', 'rules']

const rangeOf = (rule: any): PortRange => [rule.port_start, rule.port_end]

const portText = ({ port_start, port_end }: any) =>
  port_start === port_end ? `${port_start}` : `${port_start}-${port_end}`

const nameOf = (rule: any) =>
  [`${portText(rule)}/${rule.protocol}`, rule.address, strategyText(rule.strategy)]
    .filter(Boolean)
    .join(' ')

/** 端口、地址含关键字，或端口范围覆盖该端口 */
const match = (rule: any, keyword: string) =>
  portText(rule).includes(keyword) ||
  rule.address.includes(keyword) ||
  (rule.port_start <= Number(keyword) && Number(keyword) <= rule.port_end)

export default function RuleView() {
  const [createOpen, setCreateOpen] = useState(false)
  const createButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
      {$gettext('Create Rule')}
    </Button>
  )
  const [importing, runImport] = useAsyncPending()
  const {
    tableProps,
    bulkDeleteProps,
    loading,
    error,
    setSelectedRowKeys,
    refresh,
    handleSearch,
    protocolColumn,
    directionColumn,
    actionColumn,
  } = useRuleTable({
    queryKey: listKey,
    list: (page, pageSize) => firewall.rules(page, pageSize),
    remove: (rule) => firewall.deleteRule(rule),
    nameOf,
    rangeOf,
    match,
    createButton,
  })

  const selectUnused = async () => {
    const rules = await refresh()
    if (!rules) return
    const unused = rules.filter(
      (rule) =>
        rule.direction === 'in' &&
        rule.strategy === 'accept' &&
        !rule.in_use &&
        !rule.forwards?.length,
    )
    setSelectedRowKeys(unused.map(ruleKey))
    if (unused.length === 0) {
      message.info($gettext('No inbound allow rules with unoccupied ports'))
    }
  }

  const handleStrategy = async (rule: any, strategy: string) => {
    await firewall.updateRuleStrategy(rule, strategy)
    await queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Saved successfully'))
  }

  const handleImport = async (file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    const { succeeded, failed } = await firewall.importRules(formData)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message[failed ? 'warning' : 'success'](
      $gettext('Import finished: %{succeeded} succeeded, %{failed} failed', { succeeded, failed }),
    )
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Port'),
      key: 'port',
      width: 130,
      resizable: true,
      ellipsis: true,
      render: (_, row) => portText(row),
    },
    {
      title: $gettext('Strategy'),
      key: 'strategy',
      width: 110,
      render: (_, row) => (
        <StrategyCell
          name={`${portText(row)}/${row.protocol}`}
          rule={row}
          range={rangeOf(row)}
          onChange={(strategy) => handleStrategy(row, strategy)}
        />
      ),
    },
    {
      title: $gettext('Status'),
      key: 'in_use',
      minWidth: 210,
      render: (_, row) => (
        <Flex wrap align="center" gap="small">
          {row.in_use && <InUseBadge port={row.port_start} protocol={row.protocol} />}
          {/* 转发的端口无进程监听，须单独标记 */}
          {row.forwards?.length > 0 && <ForwardTag forwards={row.forwards} />}
          {!row.in_use && !row.forwards?.length && (
            <Badge status="default" text={$gettext('Not Used')} />
          )}
        </Flex>
      ),
    },
    directionColumn,
    protocolColumn,
    {
      title: $gettext('Address'),
      key: 'address',
      minWidth: 150,
      render: (_, row) => <AddressText>{row.address || $gettext('All')}</AddressText>,
    },
    actionColumn,
  ]

  return (
    <>
      <TableToolbar
        extra={
          <>
            <SearchInput
              placeholder={$gettext('Search by port or address')}
              onSearch={handleSearch}
            />
            <RefreshButton loading={loading} onClick={refresh} />
          </>
        }
      >
        {createButton}
        <Upload
          accept=".xlsx"
          showUploadList={false}
          disabled={importing}
          customRequest={({ file }) => void runImport(() => handleImport(file as File))}
        >
          <Button loading={importing}>{$gettext('Import')}</Button>
        </Upload>
        <Button href={firewall.ruleExportUrl} target="_blank">
          {$gettext('Export')}
        </Button>
        <AppButton onClick={selectUnused}>{$gettext('Select Unused Port Rules')}</AppButton>
        <BulkDeleteButton {...bulkDeleteProps} />
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable {...tableProps} columns={columns} />
      )}
      <CreateModal open={createOpen} onOpenChange={setCreateOpen} />
    </>
  )
}

function InUseBadge({ port, protocol }: { port: number; protocol: string }) {
  return (
    <Popover
      trigger="click"
      placement="bottom"
      destroyOnHidden
      content={<PortUsage port={port} protocol={protocol === 'tcp/udp' ? 'tcp' : protocol} />}
    >
      <Badge
        status="success"
        text={$gettext('In Use')}
        className="cursor-pointer hover:opacity-60"
      />
    </Popover>
  )
}

function PortUsage({ port, protocol }: { port: number; protocol: string }) {
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['firewall', 'portUsage', port, protocol],
    queryFn: () => muteAlert(() => firewall.portUsage(port, protocol)),
  })

  if (error) return <LoadError error={error} onRetry={refetch} />
  if (isPending) return <Spin size="small" className="p-3" />
  if (!data?.length) return $gettext('No process information')
  return (
    <div className="cus-scroll-y max-h-75 max-w-80 divide-y divide-border-default md:max-w-120">
      {data.map((process: any) => (
        <div key={process.pid} className="py-2 first:pt-0 last:pb-0">
          <Flex gap="small">
            <strong>{process.name}</strong>
            <Typography.Text type="secondary">PID: {process.pid}</Typography.Text>
          </Flex>
          <div className="mt-1 font-mono text-xs break-all text-text-secondary">
            {process.command}
          </div>
        </div>
      ))}
    </div>
  )
}

function ForwardTag({ forwards }: { forwards: any[] }) {
  return (
    <Popover
      placement="bottom"
      content={
        <Flex vertical gap="small">
          {forwards.map((forward) => (
            <Flex key={ruleKey(forward)} gap="small" className="whitespace-nowrap">
              {`${forward.port} → ${forward.target_ip || $gettext('Local')}:${forward.target_port}`}
              <Typography.Text type="secondary">{forward.protocol}</Typography.Text>
            </Flex>
          ))}
        </Flex>
      }
    >
      <Tag>{$gettext('Port Forwarding')}</Tag>
    </Popover>
  )
}
