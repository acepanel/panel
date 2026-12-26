import { useQuery } from '@tanstack/react-query'
import { Flex, Tag, Typography } from 'antd'

import postgresql from '@/api/apps/postgresql'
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
import TopSQL from '@/views/apps/mysql/TopSQL'

export default function PostgresqlPerformanceView() {
  // 放在子标签之外，切换时保留排序
  const sort = useRemoteSort()

  return (
    <SubTabs
      items={[
        { key: 'sessions', label: $gettext('Sessions'), children: <Sessions /> },
        {
          key: 'top-sql',
          label: 'Top SQL',
          children: (
            <TopSQL
              api={postgresql}
              slug="postgresql"
              service="postgresql"
              sort={sort}
              columns={[
                { key: 'rows', title: $gettext('Rows'), width: 120 },
                {
                  key: 'hit_rate',
                  title: $gettext('Cache Hit Rate'),
                  width: 160,
                  format: (rate) => `${rate}%`,
                },
              ]}
              tips={{
                disabled: $gettext(
                  'pg_stat_statements is not enabled. After enabling, SQL performance statistics will be collected, a restart of PostgreSQL is required.',
                ),
                pendingRestart: $gettext(
                  'pg_stat_statements is configured, restart PostgreSQL to take effect.',
                ),
              }}
            />
          ),
        },
      ]}
    />
  )
}

// 经本机套接字连接时没有客户端地址
const clientOf = (row: any) => [row.user, row.client_addr].filter(Boolean).join('@')

function Sessions() {
  const queryKey = ['postgresql', 'sessions']
  const { data, error, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () => muteAlert(() => postgresql.sessions()),
  })

  const handleTerminate = async (pid: number) => {
    await postgresql.terminateSession(pid)
    void queryClient.invalidateQueries({ queryKey })
    message.success($gettext('Terminated successfully'))
  }

  if (error) return <LoadError error={error} onRetry={refetch} />

  return (
    <>
      <SubTabsExtra>
        <RefreshButton loading={isFetching} onClick={() => refetch()} />
      </SubTabsExtra>
      <DataTable<any>
        rowKey="pid"
        size="small"
        striped
        scroll={{ y: '60vh' }}
        loading={isFetching}
        columns={[
          {
            title: 'PID',
            key: 'pid',
            dataIndex: 'pid',
            width: 75,
            sorter: (a, b) => a.pid - b.pid,
          },
          {
            title: `${$gettext('User')}@${$gettext('Client')}`,
            key: 'user',
            minWidth: 160,
            ellipsis: true,
            render: (_, row) => clientOf(row),
          },
          {
            title: $gettext('Database'),
            key: 'database',
            dataIndex: 'database',
            width: 100,
            ellipsis: true,
            render: (database) => database || '-',
          },
          {
            title: $gettext('State'),
            key: 'state',
            width: 190,
            render: (_, { state, blocked_by: pids, wait_event_type: type, wait_event: event }) => (
              <>
                <Flex wrap align="center" className="gap-x-2">
                  {state || '-'}
                  {pids && (
                    <Tag color="red">
                      {$gettext('Blocked By')} {pids}
                    </Tag>
                  )}
                </Flex>
                {event && (
                  <Typography.Text
                    type="secondary"
                    className="text-xs"
                    ellipsis={{ tooltip: `${$gettext('Wait Event')} ${type}: ${event}` }}
                  >
                    {`${type}: ${event}`}
                  </Typography.Text>
                )}
              </>
            ),
          },
          {
            title: 'SQL',
            key: 'query',
            dataIndex: 'query',
            minWidth: 210,
            render: (sql) => <SqlDetail sql={sql} />,
          },
          {
            title: $gettext('Transaction Duration'),
            key: 'xact_seconds',
            dataIndex: 'xact_seconds',
            width: 175,
            align: 'end',
            sorter: (a, b) => a.xact_seconds - b.xact_seconds,
            render: formatShortDuration,
          },
          {
            title: $gettext('Query Duration'),
            key: 'query_seconds',
            dataIndex: 'query_seconds',
            width: 140,
            align: 'end',
            sorter: (a, b) => a.query_seconds - b.query_seconds,
            render: formatShortDuration,
          },
          {
            title: $gettext('Actions'),
            key: 'actions',
            width: 90,
            render: (_, row) => (
              <RowActions
                actions={[
                  {
                    key: 'terminate',
                    label: $gettext('Terminate'),
                    danger: true,
                    confirm: {
                      title: $gettext('Confirm Terminate'),
                      content: $gettext('Are you sure you want to terminate session %{ pid }?', {
                        pid: `${row.pid} (${clientOf(row)})`,
                      }),
                      okText: $gettext('Terminate'),
                    },
                    onClick: () => handleTerminate(row.pid),
                  },
                ]}
              />
            ),
          },
        ]}
        dataSource={data ?? []}
      />
    </>
  )
}
