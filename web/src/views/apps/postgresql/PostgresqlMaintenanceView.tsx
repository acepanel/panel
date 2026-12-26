import { useQuery } from '@tanstack/react-query'
import { Card, Flex, Select, Tag } from 'antd'
import { useState } from 'react'

import postgresql from '@/api/apps/postgresql'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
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
import { toOptions } from '@/utils/options'
import { queryClient } from '@/utils/query'
import { notifyTaskSubmitted } from '@/utils/task'

interface TableName {
  schema: string
  table: string
}

const operations = [
  { key: 'vacuum', label: 'VACUUM' },
  { key: 'analyze', label: 'ANALYZE' },
  { key: 'repack', label: 'REPACK' },
  { key: 'vacuum_full', label: 'VACUUM FULL', danger: true },
]

const formatNumber = (value: number) => value.toLocaleString()

const walKey = ['postgresql', 'wal']

export default function PostgresqlMaintenanceView() {
  // 放在子标签之外，切换时保留所选数据库与排序
  const [database, setDatabase] = useState<string>()
  const sort = useRemoteSort()

  return (
    <SubTabs
      items={[
        {
          key: 'bloat',
          label: $gettext('Table Bloat'),
          children: <Bloat selected={database} onSelectedChange={setDatabase} sort={sort} />,
        },
        { key: 'wal', label: 'WAL', children: <Wal /> },
      ]}
    />
  )
}

interface BloatProps {
  /** 未选择时使用默认数据库 */
  selected?: string
  onSelectedChange: (database: string) => void
  sort: ReturnType<typeof useRemoteSort>
}

function Bloat({ selected, onSelectedChange, sort }: BloatProps) {
  const databases = useQuery<string[]>({
    queryKey: ['postgresql', 'databases'],
    queryFn: () => muteAlert(() => postgresql.databases()),
  })
  const names = databases.data ?? []
  const database = selected ?? (names.includes('postgres') ? 'postgres' : names[0])

  const { sortParams, sortOrderOf, handleTableChange } = sort
  const { data, items, loading, pagination, refresh, ...tables } = usePagedTable({
    queryKey: ['postgresql', 'bloat', database, sortParams],
    queryFn: (page, pageSize) =>
      muteAlert(() => postgresql.bloat({ database, page, limit: pageSize, ...sortParams })),
    enabled: !!database,
    defaultPageSize: 50,
    pageSizes: [50, 100, 200, 500],
  })
  const fetching = databases.isFetching || loading
  const error = databases.error ?? tables.error

  // 勾选跨页保留，换库或刷新时清空
  const [checkedKeys, setCheckedKeys] = useState<string[]>([])
  const checkedTables = checkedKeys.map((key) => {
    const [schema, table] = key.split('|')
    return { schema: schema!, table: table! }
  })

  const handleDatabaseChange = (name: string) => {
    setCheckedKeys([])
    onSelectedChange(name)
  }

  const handleRefresh = () => {
    setCheckedKeys([])
    return Promise.all([
      (!database || databases.error) && databases.refetch(),
      database && refresh(),
    ])
  }

  const handleInstallRepack = async () => {
    await postgresql.installExtension('pg_repack')
    notifyTaskSubmitted()
  }

  const maintenanceActions = (tables: TableName[]) => {
    const target =
      tables.length > 3
        ? $gettext('%{ count } selected tables', { count: tables.length })
        : tables.map(({ schema, table }) => `${schema}.${table}`).join(', ')

    return operations.map(({ key, label, danger }) => ({
      key,
      label,
      danger,
      confirm: {
        type: danger ? ('danger' as const) : ('normal' as const),
        title: $gettext('Confirm Operation'),
        okText: label,
        content:
          key === 'vacuum_full'
            ? $gettext(
                'VACUUM FULL rewrites the entire table and holds an exclusive lock, blocking all reads and writes until it finishes. It may take a long time for large tables. Are you sure you want to run it on %{ table }?',
                { table: target },
              )
            : $gettext('Are you sure you want to run %{ op } on %{ table }?', {
                op: label,
                table: target,
              }),
      },
      onClick: async () => {
        await postgresql.runMaintenance({ database, tables, operation: key })
        notifyTaskSubmitted()
      },
    }))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Table'),
      key: 'table',
      minWidth: 158,
      resizable: true,
      ellipsis: true,
      render: (_, { schema, table }) => `${schema}.${table}`,
    },
    {
      title: $gettext('Size'),
      key: 'size',
      dataIndex: 'size',
      width: 105,
      align: 'end',
      sorter: true,
      sortOrder: sortOrderOf('size'),
    },
    {
      title: $gettext('Live Tuples'),
      key: 'live_tuples',
      dataIndex: 'live_tuples',
      width: 125,
      align: 'end',
      sorter: true,
      sortOrder: sortOrderOf('live_tuples'),
      render: formatNumber,
    },
    {
      title: $gettext('Dead Tuples'),
      key: 'dead_tuples',
      dataIndex: 'dead_tuples',
      width: 135,
      align: 'end',
      sorter: true,
      // 不指定排序时后端按此列降序
      sortOrder: sortParams.sort ? sortOrderOf('dead_tuples') : 'descend',
      render: formatNumber,
    },
    {
      title: $gettext('Dead Rate'),
      key: 'dead_rate',
      dataIndex: 'dead_rate',
      width: 125,
      align: 'end',
      sorter: true,
      sortOrder: sortOrderOf('dead_rate'),
      render: (rate) => (
        <Tag color={rate >= 20 ? 'red' : rate >= 10 ? 'orange' : undefined}>{rate}%</Tag>
      ),
    },
    {
      title: $gettext('Last Vacuum'),
      key: 'last_vacuum',
      width: 155,
      sorter: true,
      sortOrder: sortOrderOf('last_vacuum'),
      render: (_, row) => row.last_vacuum || row.last_autovacuum || '-',
    },
    {
      title: $gettext('Last Analyze'),
      key: 'last_analyze',
      width: 155,
      sorter: true,
      sortOrder: sortOrderOf('last_analyze'),
      render: (_, row) => row.last_analyze || row.last_autoanalyze || '-',
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 170,
      render: (_, { schema, table }) => (
        <RowActions
          max={2}
          actions={maintenanceActions([{ schema, table }]).filter(
            ({ key }) => key !== 'repack' || data?.repack_installed,
          )}
        />
      ),
    },
  ]

  return (
    <>
      <SubTabsExtra>
        {maintenanceActions(checkedTables).map(({ key, label, danger, confirm, onClick }) =>
          key === 'repack' && data && !data.repack_installed ? (
            <ConfirmDialog
              key={key}
              title={$gettext('Not Installed')}
              content={$gettext('Are you sure you want to install %{ name }?', {
                name: 'pg_repack',
              })}
              okText={$gettext('Install')}
              onConfirm={handleInstallRepack}
            >
              <AppButton>{label}</AppButton>
            </ConfirmDialog>
          ) : (
            <ConfirmDialog
              key={key}
              {...confirm}
              onConfirm={async () => {
                await onClick()
                setCheckedKeys([])
              }}
            >
              <AppButton danger={danger} disabled={checkedKeys.length === 0}>
                {label}
              </AppButton>
            </ConfirmDialog>
          ),
        )}
        <Select
          className="w-60"
          loading={databases.isFetching}
          options={toOptions(names)}
          value={database}
          onChange={handleDatabaseChange}
        />
        <RefreshButton loading={fetching} onClick={handleRefresh} />
      </SubTabsExtra>
      {error ? (
        <LoadError error={error} onRetry={handleRefresh} />
      ) : (
        <DataTable
          rowKey={(row) => `${row.schema}|${row.table}`}
          striped
          virtual
          scroll={{ y: '60vh' }}
          loading={fetching}
          columns={columns}
          dataSource={items}
          rowSelection={{
            selectedRowKeys: checkedKeys,
            preserveSelectedRowKeys: true,
            fixed: true,
            onChange: (keys) => setCheckedKeys(keys as string[]),
          }}
          pagination={pagination}
          onChange={handleTableChange}
        />
      )}
    </>
  )
}

function Wal() {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: walKey,
    queryFn: () => muteAlert(() => postgresql.wal()),
  })

  if (error || !data) return <LoadState error={error} onRetry={refetch} />

  return (
    <>
      <SubTabsExtra>
        <RefreshButton loading={isFetching} onClick={() => refetch()} />
      </SubTabsExtra>
      <Flex vertical gap="medium">
        <Card title={$gettext('WAL Status')}>
          <InfoList
            items={[
              [$gettext('WAL Size'), data.wal_size],
              [$gettext('Archived Count'), formatNumber(data.archiver.archived_count)],
              [$gettext('Archive Failed Count'), formatNumber(data.archiver.failed_count)],
            ]}
          />
        </Card>
        <Card title={$gettext('Replication Slots')}>
          <SlotTable slots={data.slots} />
        </Card>
        {data.replications.length > 0 && (
          <Card title={$gettext('Replication Status')}>
            <ReplicationTable replications={data.replications} />
          </Card>
        )}
      </Flex>
    </>
  )
}

function SlotTable({ slots }: { slots: any[] }) {
  const handleDrop = async (name: string) => {
    await postgresql.dropReplicationSlot(name)
    void queryClient.invalidateQueries({ queryKey: walKey })
    message.success($gettext('Deleted successfully'))
  }

  return (
    <DataTable<any>
      rowKey="name"
      striped
      columns={[
        {
          title: $gettext('Slot Name'),
          key: 'name',
          dataIndex: 'name',
          minWidth: 180,
          ellipsis: true,
        },
        { title: $gettext('Type'), key: 'type', dataIndex: 'type', width: 110 },
        {
          title: $gettext('Active'),
          key: 'active',
          dataIndex: 'active',
          width: 100,
          render: (active) => (
            <Tag color={active ? 'green' : 'orange'}>
              {active ? $gettext('Yes') : $gettext('No')}
            </Tag>
          ),
        },
        {
          title: $gettext('Retained WAL'),
          key: 'retained_wal',
          dataIndex: 'retained_wal',
          width: 150,
          align: 'end',
        },
        {
          title: $gettext('Actions'),
          key: 'actions',
          width: 100,
          render: (_, { name, active }) => (
            <RowActions
              actions={[
                // 使用中的槽不能删除
                !active &&
                  deleteAction({
                    content: $gettext(
                      'After deleting slot %{ name }, the corresponding subscription or standby will not be able to continue syncing. Are you sure?',
                      { name },
                    ),
                    countdown: 5,
                    onClick: () => handleDrop(name),
                  }),
              ]}
            />
          ),
        },
      ]}
      dataSource={slots}
    />
  )
}

function ReplicationTable({ replications }: { replications: any[] }) {
  return (
    <DataTable<any>
      rowKey="key"
      striped
      columns={[
        {
          title: $gettext('Client'),
          key: 'client_addr',
          dataIndex: 'client_addr',
          minWidth: 150,
        },
        { title: $gettext('State'), key: 'state', dataIndex: 'state', width: 120 },
        {
          title: $gettext('Sync State'),
          key: 'sync_state',
          dataIndex: 'sync_state',
          width: 135,
        },
        { title: $gettext('Lag'), key: 'lag', dataIndex: 'lag', width: 120, align: 'end' },
      ]}
      // 同一客户端可有多条连接
      dataSource={replications.map((item, key) => ({ ...item, key }))}
    />
  )
}
