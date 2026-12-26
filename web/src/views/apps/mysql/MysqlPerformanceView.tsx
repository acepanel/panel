import { useQuery, type QueryKey } from '@tanstack/react-query'
import { Alert, Tag } from 'antd'

import type mysql from '@/api/apps/mysql'
import SqlDetail from '@/components/common/SqlDetail'
import DataTable from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import SubTabs, { SubTabsExtra } from '@/components/system/SubTabs'
import { useRemoteSort } from '@/hooks/useRemoteSort'
import { formatShortDuration } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import TopSQL from './TopSQL'

interface MysqlPerformanceViewProps {
  api: typeof mysql
  slug: string
}

const formatNumber = (value: number) => value.toLocaleString()

export default function MysqlPerformanceView(props: MysqlPerformanceViewProps) {
  // 放在子标签之外，切换时保留排序
  const sort = useRemoteSort()

  return (
    <SubTabs
      items={[
        {
          key: 'processes',
          label: $gettext('Processes'),
          children: <Processes {...props} />,
        },
        {
          key: 'transactions',
          label: $gettext('Transactions & Locks'),
          children: <Transactions {...props} />,
        },
        {
          key: 'top-sql',
          label: 'Top SQL',
          children: (
            <TopSQL
              {...props}
              service="mysqld"
              sort={sort}
              columns={[
                { key: 'rows_sent', title: $gettext('Rows Sent'), width: 130 },
                { key: 'rows_examined', title: $gettext('Rows Examined'), width: 165 },
              ]}
              tips={{
                unsupported: $gettext(
                  'This instance was built without performance_schema support, SQL statistics are not available.',
                ),
                disabled: $gettext(
                  'performance_schema is not enabled. After enabling, SQL performance statistics will be collected, which increases memory usage and requires a restart.',
                ),
                pendingRestart: $gettext(
                  'performance_schema is configured, restart the service to take effect.',
                ),
              }}
            />
          ),
        },
      ]}
    />
  )
}

interface KillActionProps {
  api: typeof mysql
  id: number
  /** 终止后要刷新的查询 */
  queryKey: QueryKey
  label?: string
  content: string
}

function KillAction({
  api,
  id,
  queryKey,
  label = $gettext('Terminate'),
  content,
}: KillActionProps) {
  const handleKill = async () => {
    await api.killProcess(id)
    void queryClient.invalidateQueries({ queryKey })
    message.success($gettext('Terminated successfully'))
  }

  return (
    <RowActions
      actions={[
        {
          key: 'kill',
          label,
          danger: true,
          confirm: { title: $gettext('Confirm Terminate'), content, okText: $gettext('Terminate') },
          onClick: handleKill,
        },
      ]}
    />
  )
}

function Processes({ api, slug }: MysqlPerformanceViewProps) {
  const queryKey = [slug, 'processes']
  const { data, error, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () => muteAlert(() => api.processes()),
  })

  if (error) return <LoadError error={error} onRetry={refetch} />

  return (
    <>
      <SubTabsExtra>
        <RefreshButton loading={isFetching} onClick={() => refetch()} />
      </SubTabsExtra>
      <DataTable<any>
        rowKey="id"
        size="small"
        striped
        scroll={{ y: '60vh' }}
        loading={isFetching}
        columns={[
          { title: 'ID', key: 'id', dataIndex: 'id', width: 80, sorter: (a, b) => a.id - b.id },
          {
            title: `${$gettext('User')}@${$gettext('Host')}`,
            key: 'user',
            minWidth: 180,
            ellipsis: true,
            render: (_, { user, host }) => `${user}@${host}`,
          },
          {
            title: $gettext('Database'),
            key: 'db',
            dataIndex: 'db',
            width: 110,
            ellipsis: true,
            render: (db) => db || '-',
          },
          {
            title: $gettext('State'),
            key: 'state',
            minWidth: 160,
            ellipsis: true,
            render: (_, { command, state }) => [command, state].filter(Boolean).join(' · '),
          },
          {
            title: 'SQL',
            key: 'info',
            dataIndex: 'info',
            minWidth: 250,
            render: (sql) => <SqlDetail sql={sql} />,
          },
          {
            title: $gettext('Duration'),
            key: 'time',
            dataIndex: 'time',
            width: 110,
            align: 'end',
            sorter: (a, b) => a.time - b.time,
            render: formatShortDuration,
          },
          {
            title: $gettext('Actions'),
            key: 'actions',
            width: 90,
            render: (_, { id, user, host }) => (
              <KillAction
                api={api}
                id={id}
                queryKey={queryKey}
                content={$gettext('Are you sure you want to terminate connection %{ id }?', {
                  id: `${id} (${user}@${host})`,
                })}
              />
            ),
          },
        ]}
        dataSource={data ?? []}
      />
    </>
  )
}

function Transactions({ api, slug }: MysqlPerformanceViewProps) {
  const queryKey = [slug, 'transactions']
  const { data, error, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () => muteAlert(() => api.transactions()),
  })

  if (error) return <LoadError error={error} onRetry={refetch} />

  // 同一对连接可能因多个锁重复出现，没有唯一字段
  const lockWaits = (data?.lock_waits ?? []).map((row: any, key: number) => ({ ...row, key }))

  return (
    <>
      <SubTabsExtra>
        <RefreshButton loading={isFetching} onClick={() => refetch()} />
      </SubTabsExtra>
      {lockWaits.length > 0 && (
        <>
          <Alert
            showIcon
            className="mb-4"
            type="warning"
            title={$gettext('Lock waits detected, check the blocking connections below.')}
          />
          <DataTable<any>
            className="mb-4"
            size="small"
            striped
            loading={isFetching}
            columns={[
              {
                title: $gettext('Waiting Thread'),
                key: 'waiting_thread_id',
                dataIndex: 'waiting_thread_id',
                width: 130,
              },
              {
                title: $gettext('Waiting SQL'),
                key: 'waiting_query',
                dataIndex: 'waiting_query',
                minWidth: 200,
                render: (sql) => <SqlDetail sql={sql} />,
              },
              {
                title: $gettext('Blocking Thread'),
                key: 'blocking_thread_id',
                dataIndex: 'blocking_thread_id',
                width: 130,
              },
              {
                title: $gettext('Blocking SQL'),
                key: 'blocking_query',
                dataIndex: 'blocking_query',
                minWidth: 200,
                render: (sql) => <SqlDetail sql={sql} />,
              },
              {
                title: $gettext('Actions'),
                key: 'actions',
                width: 160,
                render: (_, { blocking_thread_id: id }) => (
                  <KillAction
                    api={api}
                    id={id}
                    queryKey={queryKey}
                    label={$gettext('Terminate Blocker')}
                    content={$gettext(
                      'Are you sure you want to terminate the blocking connection %{ id }?',
                      { id },
                    )}
                  />
                ),
              },
            ]}
            dataSource={lockWaits}
          />
        </>
      )}
      <DataTable<any>
        // 只读事务的 ID 可能同为 0
        rowKey={(row) => `${row.thread_id}:${row.id}`}
        size="small"
        striped
        scroll={{ y: '50vh' }}
        loading={isFetching}
        columns={[
          {
            title: $gettext('Transaction ID'),
            key: 'id',
            dataIndex: 'id',
            width: 140,
            ellipsis: true,
          },
          {
            title: $gettext('Thread ID'),
            key: 'thread_id',
            dataIndex: 'thread_id',
            width: 100,
          },
          {
            title: $gettext('State'),
            key: 'state',
            width: 120,
            render: (_, row) => (
              <Tag color={row.state === 'LOCK WAIT' ? 'red' : undefined}>{row.state}</Tag>
            ),
          },
          {
            title: 'SQL',
            key: 'query',
            dataIndex: 'query',
            minWidth: 180,
            render: (sql) => <SqlDetail sql={sql} />,
          },
          {
            title: $gettext('Duration'),
            key: 'seconds',
            dataIndex: 'seconds',
            width: 110,
            align: 'end',
            sorter: (a, b) => a.seconds - b.seconds,
            render: formatShortDuration,
          },
          {
            title: $gettext('Rows Locked'),
            key: 'rows_locked',
            dataIndex: 'rows_locked',
            width: 125,
            align: 'end',
            sorter: (a, b) => a.rows_locked - b.rows_locked,
            render: formatNumber,
          },
          {
            title: $gettext('Rows Modified'),
            key: 'rows_modified',
            dataIndex: 'rows_modified',
            width: 135,
            align: 'end',
            sorter: (a, b) => a.rows_modified - b.rows_modified,
            render: formatNumber,
          },
          {
            title: $gettext('Actions'),
            key: 'actions',
            width: 90,
            render: (_, { thread_id: id }) => (
              <KillAction
                api={api}
                id={id}
                queryKey={queryKey}
                content={$gettext('Are you sure you want to terminate connection %{ id }?', { id })}
              />
            ),
          },
        ]}
        dataSource={data?.transactions ?? []}
      />
    </>
  )
}
