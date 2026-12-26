import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Card, Select, Tag } from 'antd'
import { useState } from 'react'

import type mysql from '@/api/apps/mysql'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DataTable from '@/components/system/DataTable'
import InfoList from '@/components/system/InfoList'
import LoadError from '@/components/system/LoadError'
import LoadState from '@/components/system/LoadState'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import SubTabs, { SubTabsExtra } from '@/components/system/SubTabs'
import { usePagedTable } from '@/hooks/usePagedTable'
import { useRemoteSort } from '@/hooks/useRemoteSort'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import { notifyTaskSubmitted } from '@/utils/task'

interface ViewProps {
  api: typeof mysql
  slug: string
}

interface MysqlMaintenanceViewProps extends ViewProps {
  /** 打开主配置标签 */
  onOpenConfig: () => void
}

export default function MysqlMaintenanceView({
  onOpenConfig,
  ...props
}: MysqlMaintenanceViewProps) {
  // 放在子标签之外，切换时保留所选数据库与排序
  const [database, setDatabase] = useState('')
  const sort = useRemoteSort()

  return (
    <SubTabs
      items={[
        {
          key: 'tables',
          label: $gettext('Table Maintenance'),
          children: (
            <Tables {...props} database={database} onDatabaseChange={setDatabase} sort={sort} />
          ),
        },
        {
          key: 'binlog',
          label: 'Binlog',
          children: <Binlog {...props} onOpenConfig={onOpenConfig} />,
        },
        {
          key: 'replication',
          label: $gettext('Replication'),
          children: <Replication {...props} />,
        },
      ]}
    />
  )
}

interface TableRef {
  database: string
  table: string
}

const operations = ['optimize', 'analyze']

const tableRowKey = ({ database, table }: TableRef) => `${database}|${table}`

const fragmentColor = (rate: number) => (rate >= 30 ? 'red' : rate >= 10 ? 'orange' : undefined)

const confirmOf = (operation: string, tables: TableRef[]) => {
  const target =
    tables.length > 3
      ? $gettext('%{ count } selected tables', { count: tables.length })
      : tables.map(({ database, table }) => `${database}.${table}`).join(', ')
  return {
    title: $gettext('Confirm Operation'),
    okText: operation.toUpperCase(),
    content:
      operation === 'optimize'
        ? $gettext(
            'OPTIMIZE will rebuild the InnoDB table, which may take a long time for large tables. Are you sure you want to run it on %{ table }?',
            { table: target },
          )
        : $gettext('Are you sure you want to run %{ op } on %{ table }?', {
            op: operation.toUpperCase(),
            table: target,
          }),
  }
}

interface TablesProps extends ViewProps {
  /** 为空时查看全部数据库 */
  database: string
  onDatabaseChange: (database: string) => void
  sort: ReturnType<typeof useRemoteSort>
}

function Tables({ api, slug, database, onDatabaseChange, sort }: TablesProps) {
  // 勾选跨页保留，换库或刷新时清空
  const [selected, setSelected] = useState<TableRef[]>([])
  const databases = useQuery({
    queryKey: [slug, 'databases'],
    queryFn: () => muteAlert(() => api.databases()),
  })
  const { sortParams, sortOrderOf, handleTableChange } = sort
  const { items, loading, pagination, refresh, ...tables } = usePagedTable({
    queryKey: [slug, 'tables', database, sortParams],
    queryFn: (page, pageSize) =>
      muteAlert(() => api.tables({ database, page, limit: pageSize, ...sortParams })),
    defaultPageSize: 50,
    pageSizes: [50, 100, 200, 500],
  })

  const error = databases.error ?? tables.error

  const handleRefresh = () => {
    setSelected([])
    return Promise.all([databases.error && databases.refetch(), refresh()])
  }

  const handleMaintenance = async (operation: string, rows: TableRef[]) => {
    await api.runMaintenance({
      tables: rows.map(({ database, table }) => ({ database, table })),
      operation,
    })
    notifyTaskSubmitted()
  }

  const handleBulk = async (operation: string) => {
    await handleMaintenance(operation, selected)
    setSelected([])
  }

  return (
    <>
      <SubTabsExtra>
        {operations.map((operation) => (
          <ConfirmDialog
            key={operation}
            {...confirmOf(operation, selected)}
            onConfirm={() => handleBulk(operation)}
          >
            <AppButton disabled={selected.length === 0}>{operation.toUpperCase()}</AppButton>
          </ConfirmDialog>
        ))}
        <Select
          className="w-60"
          options={[
            { label: $gettext('All databases'), value: '' },
            ...(databases.data ?? []).map((name: string) => ({ label: name, value: name })),
          ]}
          value={database}
          onChange={(value) => {
            setSelected([])
            onDatabaseChange(value)
          }}
        />
        <RefreshButton loading={loading} onClick={handleRefresh} />
      </SubTabsExtra>
      {error ? (
        <LoadError error={error} onRetry={handleRefresh} />
      ) : (
        <DataTable<any>
          rowKey={tableRowKey}
          striped
          virtual
          scroll={{ y: '60vh' }}
          loading={loading}
          columns={[
            {
              title: $gettext('Database'),
              key: 'database',
              dataIndex: 'database',
              width: 130,
              ellipsis: true,
            },
            {
              title: $gettext('Table'),
              key: 'table',
              dataIndex: 'table',
              minWidth: 150,
              ellipsis: true,
            },
            { title: $gettext('Engine'), key: 'engine', dataIndex: 'engine', width: 100 },
            {
              title: $gettext('Rows'),
              key: 'rows',
              dataIndex: 'rows',
              width: 120,
              align: 'end',
              render: (rows) => rows.toLocaleString(),
              sorter: true,
              sortOrder: sortOrderOf('rows'),
            },
            {
              title: $gettext('Size'),
              key: 'size',
              dataIndex: 'size',
              width: 120,
              align: 'end',
              sorter: true,
              // 后端缺省按大小降序
              sortOrder: sortParams.sort ? sortOrderOf('size') : 'descend',
            },
            {
              title: $gettext('Fragment Rate'),
              key: 'fragment_rate',
              width: 155,
              align: 'end',
              sorter: true,
              sortOrder: sortOrderOf('fragment_rate'),
              render: (_, row) => {
                const rate = Math.round(row.fragment_rate * 10) / 10
                return <Tag color={fragmentColor(rate)}>{rate}%</Tag>
              },
            },
            {
              title: $gettext('Actions'),
              key: 'actions',
              width: 185,
              render: (_, row) => (
                <RowActions
                  actions={operations.map((operation) => ({
                    key: operation,
                    label: operation.toUpperCase(),
                    confirm: confirmOf(operation, [row]),
                    onClick: () => handleMaintenance(operation, [row]),
                  }))}
                />
              ),
            },
          ]}
          dataSource={items}
          rowSelection={{
            selectedRowKeys: selected.map(tableRowKey),
            preserveSelectedRowKeys: true,
            fixed: true,
            onChange: (_, rows) => setSelected(rows),
          }}
          pagination={pagination}
          onChange={handleTableChange}
        />
      )}
    </>
  )
}

function Binlog({ api, slug, onOpenConfig }: MysqlMaintenanceViewProps) {
  const queryKey = [slug, 'binlogs']
  const { data, error, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () => muteAlert(() => api.binlogs()),
  })

  const handlePurge = async (name: string) => {
    await api.purgeBinlog(name)
    void queryClient.invalidateQueries({ queryKey })
    message.success($gettext('Purged successfully'))
  }

  if (error) return <LoadError error={error} onRetry={refetch} />

  if (data && !data.enabled) {
    return (
      <Alert
        showIcon
        type="info"
        title={$gettext('Binary log is not enabled.')}
        action={
          <Button size="small" onClick={onOpenConfig}>
            {$gettext('Main Configuration')}
          </Button>
        }
      />
    )
  }

  return (
    <>
      <SubTabsExtra>
        <RefreshButton loading={isFetching} onClick={() => refetch()} />
      </SubTabsExtra>
      <Card className="mb-4">
        <InfoList
          items={[
            [$gettext('File Count'), data?.items.length ?? '-'],
            [$gettext('Total Size'), data?.total_size ?? '-'],
          ]}
        />
      </Card>
      <DataTable<any>
        rowKey="name"
        striped
        scroll={{ y: '60vh' }}
        loading={isFetching}
        columns={[
          { title: $gettext('File'), key: 'name', dataIndex: 'name', minWidth: 200 },
          {
            title: $gettext('Size'),
            key: 'size',
            dataIndex: 'size',
            width: 140,
            align: 'end',
            sorter: (a, b) => a.size_bytes - b.size_bytes,
          },
          {
            title: $gettext('Actions'),
            key: 'actions',
            width: 160,
            render: (_, row) => (
              <RowActions
                actions={[
                  // 最早的文件之前没有可清理的
                  row.name !== data?.items[0].name && {
                    key: 'purge',
                    label: $gettext('Purge to Here'),
                    danger: true,
                    confirm: {
                      title: $gettext('Confirm Purge'),
                      content: $gettext(
                        'This will delete all binlogs before %{ file }. If a replica has not applied them yet, replication will break. Are you sure?',
                        { file: row.name },
                      ),
                      okText: $gettext('Purge'),
                      countdown: 5,
                    },
                    onClick: () => handlePurge(row.name),
                  },
                ]}
              />
            ),
          },
        ]}
        dataSource={data?.items ?? []}
      />
    </>
  )
}

const threadBadge = (value: string) =>
  value === 'Yes' ? (
    <Badge status="success" text={$gettext('Running')} />
  ) : (
    <Badge status="error" text={value || $gettext('Stopped')} />
  )

function Replication({ api, slug }: ViewProps) {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: [slug, 'replication'],
    queryFn: () => muteAlert(() => api.replication()),
  })

  if (error || !data) return <LoadState error={error} onRetry={refetch} />

  const renderStatus = () => {
    if (!data.enabled) {
      return <Alert showIcon type="info" title={$gettext('This instance is not a replica.')} />
    }
    return (
      <Card>
        <InfoList
          items={[
            [$gettext('Source Host'), data.source_host || '-'],
            [$gettext('Delay (s)'), data.seconds_behind || '-'],
            [$gettext('IO Thread'), threadBadge(data.io_running)],
            [$gettext('SQL Thread'), threadBadge(data.sql_running)],
            [$gettext('Last Error'), data.last_error, 'filled'],
          ]}
        />
      </Card>
    )
  }

  return (
    <>
      <SubTabsExtra>
        <RefreshButton loading={isFetching} onClick={() => refetch()} />
      </SubTabsExtra>
      {renderStatus()}
    </>
  )
}
