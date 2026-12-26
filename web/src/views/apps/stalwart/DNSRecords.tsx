import { useQuery } from '@tanstack/react-query'
import { Card, Flex, Select, Tag, Typography } from 'antd'
import { useState } from 'react'

import stalwart from '@/api/apps/stalwart'
import cert from '@/api/panel/cert'
import AppButton from '@/components/system/AppButton'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import LoadState from '@/components/system/LoadState'
import { useResponsive } from '@/hooks/useResponsive'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

const dnsStatus = (status: string) => {
  switch (status) {
    case 'ok':
      return { color: 'green', text: $gettext('Active') }
    case 'missing':
      return { color: 'red', text: $gettext('Missing') }
    case 'mismatch':
      return { color: 'orange', text: $gettext('Mismatch') }
    default:
      return { color: undefined, text: $gettext('Unknown') }
  }
}

function DNSStatus({ status }: { status: string }) {
  const { color, text } = dnsStatus(status)
  return <Tag color={color}>{text}</Tag>
}

function DNSGroup({ group }: { group: string }) {
  return (
    <Typography.Text type="secondary" className="text-xs">
      {group === 'required' ? $gettext('Required') : $gettext('Optional')}
    </Typography.Text>
  )
}

/** 期望值，不一致时附当前值 */
function DNSValue({ row }: { row: any }) {
  return (
    <>
      <Typography.Paragraph
        copyable
        ellipsis={{ rows: 2, tooltip: row.value }}
        className="mb-0 break-all"
      >
        {row.value}
      </Typography.Paragraph>
      {row.status === 'mismatch' && row.found && (
        <Typography.Text type="warning" className="break-all whitespace-pre-line">
          {$gettext('Current value: %{ value }', { value: row.found })}
        </Typography.Text>
      )}
    </>
  )
}

interface DNSRecordsProps {
  domain: any
  /** 未选择时用第一个 */
  account?: number
  onAccountChange: (account: number) => void
}

export default function DNSRecords({ domain, account, onAccountChange }: DNSRecordsProps) {
  const { isMobile } = useResponsive()
  // 为 null 时勾选未设置的必需记录，不一致的再添加一条会冲突，由用户决定
  const [picked, setPicked] = useState<string[] | null>(null)
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['stalwart', 'domainDNS', domain.id],
    queryFn: () => muteAlert(() => stalwart.domainDNS(domain.id)),
  })

  const records: any[] = data?.records ?? []
  // 必需在前、可选在后，同组内保持服务端顺序
  const required = records.filter((record) => record.group === 'required')
  const optional = records.filter((record) => record.group !== 'required')
  const selected =
    picked ??
    required
      .filter(({ status }) => status !== 'ok' && status !== 'mismatch')
      .map((record) => record.id)

  const handleRecheck = async () => {
    await refetch()
    setPicked(null)
  }

  const handlePublish = async (accountId: number) => {
    const { published } = await stalwart.domainDNSPublish(domain.id, accountId, selected)
    message.success($gettext('%{ count } records added', { count: String(published) }))
    void handleRecheck()
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Type'),
      key: 'type',
      width: 110,
      render: (_, row) => (
        <>
          <div>{row.type}</div>
          <DNSGroup group={row.group} />
        </>
      ),
    },
    {
      title: $gettext('Status'),
      key: 'status',
      width: 110,
      render: (_, row) => <DNSStatus status={row.status} />,
    },
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: 200,
      resizable: true,
      render: (_, row) => (
        <Typography.Text copyable className="break-all">
          {row.name}
        </Typography.Text>
      ),
    },
    {
      title: $gettext('Value'),
      key: 'value',
      minWidth: 360,
      resizable: true,
      render: (_, row) => <DNSValue row={row} />,
    },
  ]
  // 手机上并成一列，名称和值不用横向滚动
  const mobileColumns: DataTableColumn<any>[] = [
    {
      title: $gettext('DNS Records'),
      key: 'record',
      minWidth: 200,
      render: (_, row) => (
        <>
          <Flex align="center" gap="small" className="mb-1">
            <Typography.Text strong>{row.type}</Typography.Text>
            <DNSStatus status={row.status} />
            <DNSGroup group={row.group} />
          </Flex>
          <Typography.Paragraph copyable className="mb-1 break-all">
            {row.name}
          </Typography.Paragraph>
          <DNSValue row={row} />
        </>
      ),
    },
  ]

  return (
    <>
      <Flex wrap align="start" gap="medium" className="mb-4">
        <Typography.Text type="secondary" className="min-w-60 flex-1">
          {$gettext(
            'Add these records at your DNS provider for zone %{ zone }. Required records are needed for mail to be accepted by other servers; optional ones enable client autoconfig, MTA-STS and TLS reporting.',
            { zone: data?.zone || domain.name },
          )}
        </Typography.Text>
        <AppButton loading={isFetching} onClick={handleRecheck}>
          {$gettext('Recheck')}
        </AppButton>
      </Flex>
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <DataTable
          rowKey="id"
          striped
          loading={isFetching}
          columns={isMobile ? mobileColumns : columns}
          dataSource={[...required, ...optional]}
          rowSelection={{
            selectedRowKeys: selected,
            onChange: (keys) => setPicked(keys as string[]),
            getCheckboxProps: (row) => ({ disabled: row.status === 'ok' }),
          }}
        />
      )}
      <Card className="mt-4" title={$gettext('Publish via DNS Provider')}>
        <PublishForm
          account={account}
          disabled={!selected.length}
          onAccountChange={onAccountChange}
          onPublish={handlePublish}
        />
      </Card>
    </>
  )
}

interface PublishFormProps extends Pick<DNSRecordsProps, 'account' | 'onAccountChange'> {
  disabled: boolean
  onPublish: (account: number) => Promise<void>
}

function PublishForm({ account, disabled, onAccountChange, onPublish }: PublishFormProps) {
  const { data, error, refetch } = useQuery({
    queryKey: ['cert', 'dns', 1, 10000],
    queryFn: () => muteAlert(() => cert.dns(1, 10000)),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />

  const accounts: any[] = data.items
  if (!accounts.length) {
    return (
      <Typography.Text type="secondary">
        {$gettext(
          'No DNS account is configured. Add one under Certificates → DNS Accounts to publish records with one click, or add them manually.',
        )}
      </Typography.Text>
    )
  }

  const selected = account ?? accounts[0].id

  return (
    <Flex vertical gap="medium">
      <Typography.Text type="secondary">
        {$gettext(
          'Selected records that are not active yet will be added through the DNS account below. Existing records are not modified.',
        )}
      </Typography.Text>
      <Flex wrap gap="small">
        <Select
          className="w-full md:w-80"
          value={selected}
          options={accounts.map(({ id, name, type }) => ({
            label: `${name} (${type})`,
            value: id,
          }))}
          onChange={onAccountChange}
        />
        <AppButton type="primary" disabled={disabled} onClick={() => onPublish(selected)}>
          {$gettext('Add Selected Records')}
        </AppButton>
      </Flex>
    </Flex>
  )
}
