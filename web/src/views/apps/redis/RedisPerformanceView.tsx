import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Flex } from 'antd'

import type redis from '@/api/apps/redis'
import SqlDetail from '@/components/common/SqlDetail'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DataTable from '@/components/system/DataTable'
import InfoList from '@/components/system/InfoList'
import LoadError from '@/components/system/LoadError'
import LoadState from '@/components/system/LoadState'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import SubTabs, { SubTabsExtra } from '@/components/system/SubTabs'
import { formatShortDuration } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import { notifyTaskSubmitted } from '@/utils/task'

interface ViewProps {
  api: typeof redis
  service: string
}

interface RedisPerformanceViewProps extends ViewProps {
  /** 打开参数调优标签 */
  onOpenTune: () => void
}

export default function RedisPerformanceView({ onOpenTune, ...props }: RedisPerformanceViewProps) {
  return (
    <SubTabs
      items={[
        { key: 'slow-log', label: $gettext('Slow Log'), children: <SlowLog {...props} /> },
        { key: 'clients', label: $gettext('Clients'), children: <Clients {...props} /> },
        {
          key: 'memory',
          label: $gettext('Memory'),
          children: <Memory {...props} onOpenTune={onOpenTune} />,
        },
      ]}
    />
  )
}

function SlowLog({ api, service }: ViewProps) {
  const queryKey = [service, 'slowLog']
  const { data, error, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () => muteAlert(() => api.slowLog()),
  })

  const handleReset = async () => {
    await api.resetSlowLog()
    void queryClient.invalidateQueries({ queryKey })
    message.success($gettext('Reset successfully'))
  }

  if (error) return <LoadError error={error} onRetry={refetch} />

  return (
    <>
      <SubTabsExtra>
        <ConfirmDialog
          title={$gettext('Confirm Reset')}
          content={$gettext('Are you sure you want to reset the slow log?')}
          okText={$gettext('Reset')}
          onConfirm={handleReset}
        >
          <AppButton>{$gettext('Reset Slow Log')}</AppButton>
        </ConfirmDialog>
        <RefreshButton loading={isFetching} onClick={() => refetch()} />
      </SubTabsExtra>
      <DataTable<any>
        rowKey="id"
        size="small"
        striped
        virtual
        scroll={{ y: '60vh' }}
        loading={isFetching}
        columns={[
          {
            title: $gettext('Command'),
            key: 'command',
            dataIndex: 'command',
            minWidth: 200,
            render: (command) => <SqlDetail sql={command} title={$gettext('Command')} />,
          },
          {
            title: $gettext('Duration (ms)'),
            key: 'duration_us',
            dataIndex: 'duration_us',
            width: 150,
            align: 'end',
            sorter: (a, b) => a.duration_us - b.duration_us,
            render: (duration) => (Math.round(duration / 10) / 100).toLocaleString(),
          },
          {
            title: $gettext('Time'),
            key: 'time',
            dataIndex: 'time',
            width: 180,
            sorter: (a, b) => a.time.localeCompare(b.time),
          },
          {
            title: $gettext('Client'),
            key: 'client',
            dataIndex: 'client',
            width: 180,
            ellipsis: true,
          },
          { title: 'ID', key: 'id', dataIndex: 'id', width: 80, sorter: (a, b) => a.id - b.id },
        ]}
        dataSource={data ?? []}
      />
    </>
  )
}

function Clients({ api, service }: ViewProps) {
  const queryKey = [service, 'clients']
  const { data, error, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () => muteAlert(() => api.clients()),
  })

  const handleKill = async (row: any) => {
    await api.killClient(Number(row.id))
    void queryClient.invalidateQueries({ queryKey })
    message.success($gettext('Killed successfully'))
  }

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
          { title: 'ID', key: 'id', dataIndex: 'id', width: 80 },
          {
            title: $gettext('Address'),
            key: 'addr',
            dataIndex: 'addr',
            width: 180,
            ellipsis: true,
          },
          {
            title: $gettext('Name'),
            key: 'name',
            dataIndex: 'name',
            minWidth: 140,
            ellipsis: true,
            render: (name) => name || '-',
          },
          { title: $gettext('Database'), key: 'db', dataIndex: 'db', width: 100 },
          {
            title: $gettext('Command'),
            key: 'cmd',
            dataIndex: 'cmd',
            minWidth: 150,
            ellipsis: true,
            render: (cmd) => <span className="font-mono">{cmd}</span>,
          },
          {
            title: $gettext('Duration'),
            key: 'age',
            dataIndex: 'age',
            width: 130,
            align: 'end',
            sorter: (a, b) => Number(a.age) - Number(b.age),
            render: (seconds) => formatShortDuration(Number(seconds)),
          },
          {
            title: $gettext('Idle'),
            key: 'idle',
            dataIndex: 'idle',
            width: 110,
            align: 'end',
            sorter: (a, b) => Number(a.idle) - Number(b.idle),
            render: (seconds) => formatShortDuration(Number(seconds)),
          },
          {
            title: $gettext('Actions'),
            key: 'actions',
            width: 90,
            render: (_, row) => (
              <RowActions
                actions={[
                  {
                    key: 'kill',
                    label: $gettext('Kill'),
                    danger: true,
                    confirm: {
                      title: $gettext('Confirm Kill'),
                      content: $gettext('Are you sure you want to kill connection %{ addr }?', {
                        addr: row.addr,
                      }),
                      okText: $gettext('Kill'),
                    },
                    onClick: () => handleKill(row),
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

function Memory({ api, service, onOpenTune }: RedisPerformanceViewProps) {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: [service, 'memory'],
    queryFn: () => muteAlert(() => api.memory()),
  })

  const handleScanBigKeys = async () => {
    await api.scanBigKeys()
    notifyTaskSubmitted()
  }

  if (error || !data) return <LoadState error={error} onRetry={refetch} />

  return (
    <Flex vertical gap="medium">
      <SubTabsExtra>
        <ConfirmDialog
          title={$gettext('Confirm Scan')}
          content={$gettext(
            'Scanning traverses all keys and may take a while on large datasets. The result will be in the task log.',
          )}
          okText={$gettext('Scan')}
          onConfirm={handleScanBigKeys}
        >
          <AppButton>{$gettext('Scan Big Keys')}</AppButton>
        </ConfirmDialog>
        <RefreshButton loading={isFetching} onClick={() => refetch()} />
      </SubTabsExtra>
      {data.no_limit && (
        <Alert
          showIcon
          type="warning"
          title={$gettext(
            'maxmemory is not configured, memory usage can grow without limit. Set a memory limit and eviction policy in Parameter Tuning.',
          )}
          action={
            <Button size="small" onClick={onOpenTune}>
              {$gettext('Parameter Tuning')}
            </Button>
          }
        />
      )}
      {/* 只有诊断出问题时才有内容 */}
      {data.doctor && (
        <Alert
          showIcon
          type="warning"
          title={<div className="whitespace-pre-wrap">{data.doctor}</div>}
        />
      )}
      <Card>
        <InfoList
          items={data.items.map(({ name, value }: any) => [
            name,
            // 带单位的已由后端格式化
            Number.isNaN(Number(value))
              ? value
              : Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 }),
          ])}
        />
      </Card>
    </Flex>
  )
}
