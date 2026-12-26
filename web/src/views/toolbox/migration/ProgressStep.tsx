import { useInterval } from 'ahooks'
import { Button, Flex, Progress, Tag, Typography } from 'antd'
import { useEffect, useState } from 'react'

import migration, { type MigrationResult } from '@/api/panel/toolbox-migration'
import ws from '@/api/ws'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import TableToolbar from '@/components/system/TableToolbar'
import { useResponsive } from '@/hooks/useResponsive'
import { formatDateTime, formatShortDuration } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

import Notes from './Notes'
import { typeLabels } from './resources'
import { setStatus, type MigrationState } from './status'

/** 订阅进度并写入状态查询，断线后重连，返回取消函数 */
const subscribeProgress = () => {
  let disposed = false
  let socket: WebSocket | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  const reconnect = () => {
    if (!disposed) timer = setTimeout(() => connect(true), 3000)
  }

  const connect = async (retry = false) => {
    try {
      const conn = await ws.migrationProgress()
      if (disposed) return conn.close()
      socket = conn
      // 每个连接都从头推送日志
      let logs: string[] = []
      conn.onmessage = ({ data }) => {
        const { new_logs, ...status } = JSON.parse(data)
        logs = [...logs, ...(new_logs ?? [])].slice(-1500)
        setStatus({ ...status, logs })
      }
      conn.onclose = reconnect
    } catch {
      if (disposed) return
      if (!retry) message.error($gettext('Failed to subscribe to migration progress.'))
      reconnect()
    }
  }

  void connect()
  return () => {
    disposed = true
    clearTimeout(timer)
    socket?.close()
  }
}

const resultLabels = (): Record<string, { text: string; color?: string }> => ({
  pending: { text: $gettext('Pending') },
  running: { text: $gettext('Running'), color: 'blue' },
  success: { text: $gettext('Success'), color: 'green' },
  partial: { text: $gettext('Completed with warnings'), color: 'orange' },
  failed: { text: $gettext('Failed'), color: 'red' },
  skipped: { text: $gettext('Skipped') },
})

const stageLabels = (): Record<string, string> => ({
  backup: $gettext('Creating backup'),
  transfer: $gettext('Transferring'),
  import: $gettext('Importing'),
  done: $gettext('Done'),
})

interface ProgressStepProps {
  status: MigrationState
  onRetry: (keys: string[]) => Promise<void>
  onReset: () => Promise<void>
}

// 完成后需要处理的排在前面
const resultOrder = ['failed', 'skipped', 'partial', 'success']

export default function ProgressStep({ status, onRetry, onReset }: ProgressStepProps) {
  const { isMobile } = useResponsive()
  const running = status.step === 'running'
  const results = status.results ?? []
  const logs = status.logs ?? []

  useEffect(() => {
    if (running) return subscribeProgress()
  }, [running])

  const errorsOf = ({ error }: MigrationResult) => (error ? [error] : [])
  const countOf = (value: string) => results.filter((item) => item.status === value).length
  const finished = results.filter((item) => item.stage === 'done').length
  const current = results.find((item) => item.status === 'running')
  // 依赖失败的项会被跳过，要一起重试
  const unfinished = results.filter(({ status }) => status === 'failed' || status === 'skipped')

  const counts = [
    {
      key: 'success',
      color: 'green',
      text: $gettext('Success: %{ count }', { count: countOf('success') }),
    },
    {
      key: 'partial',
      color: 'orange',
      text: $gettext('With warnings: %{ count }', { count: countOf('partial') }),
    },
    {
      key: 'failed',
      color: 'red',
      text: $gettext('Failed: %{ count }', { count: countOf('failed') }),
    },
    { key: 'skipped', text: $gettext('Skipped: %{ count }', { count: countOf('skipped') }) },
  ].filter(({ key }) => countOf(key) > 0)

  const columns: (DataTableColumn<MigrationResult> | false)[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: 140,
      render: (_, row) => (
        <Flex vertical>
          {row.name}
          {isMobile && <Notes errors={errorsOf(row)} warnings={row.warnings ?? []} />}
        </Flex>
      ),
    },
    {
      title: $gettext('Type'),
      key: 'type',
      width: 115,
      render: (_, row) => typeLabels()[row.type] ?? row.type,
    },
    {
      title: $gettext('Status'),
      key: 'status',
      width: 190,
      render: (_, row) => {
        const { text, color } = resultLabels()[row.status]!
        return <Tag color={color}>{text}</Tag>
      },
    },
    running && {
      title: $gettext('Stage'),
      key: 'stage',
      width: 125,
      render: (_, row) => stageLabels()[row.stage] ?? '-',
    },
    {
      title: $gettext('Duration'),
      key: 'duration',
      width: 100,
      align: 'end',
      render: (_, row) => formatShortDuration(Math.ceil(row.duration)),
    },
    !isMobile && {
      title: $gettext('Detail'),
      key: 'detail',
      minWidth: 220,
      render: (_, row) => <Notes errors={errorsOf(row)} warnings={row.warnings ?? []} empty="-" />,
    },
  ]

  return (
    <>
      <TableToolbar
        extra={
          !running && (
            <>
              <Button href={migration.logUrl}>{$gettext('Download log')}</Button>
              <ConfirmDialog
                title={$gettext('Start a new migration')}
                content={$gettext('The current migration results and logs will be cleared.')}
                okText={$gettext('Reset')}
                onConfirm={onReset}
              >
                <AppButton type={unfinished.length > 0 ? 'default' : 'primary'}>
                  {$gettext('Start a new migration')}
                </AppButton>
              </ConfirmDialog>
              {unfinished.length > 0 && (
                <ConfirmDialog
                  title={$gettext('Retry')}
                  content={$gettext('The current migration results and logs will be cleared.')}
                  okText={$gettext('Retry')}
                  onConfirm={() => onRetry(unfinished.map(({ key }) => key))}
                >
                  <AppButton type="primary">
                    {`${$gettext('Retry')} (${unfinished.length})`}
                  </AppButton>
                </ConfirmDialog>
              )}
            </>
          )
        }
      >
        <strong>{running ? $gettext('Migrating') : $gettext('Migration done')}</strong>
        {status.started_at && (
          <MigrationTime startedAt={status.started_at} endedAt={status.ended_at} />
        )}
        {counts.length > 0 && (
          <Flex wrap gap="small">
            {counts.map(({ key, color, text }) => (
              <Tag key={key} color={color}>
                {text}
              </Tag>
            ))}
          </Flex>
        )}
      </TableToolbar>
      <Flex vertical gap="medium">
        {running && (
          <div>
            <Flex justify="space-between" gap="small" className="text-text-secondary">
              <span>
                {current
                  ? $gettext('Current project: %{ current }', {
                      current: [
                        typeLabels()[current.type] ?? current.type,
                        current.name,
                        stageLabels()[current.stage],
                      ].join(' · '),
                    })
                  : $gettext('Preparing...')}
              </span>
              {results.length > 0 && (
                <span className="whitespace-nowrap tabular-nums">
                  {finished} / {results.length}
                </span>
              )}
            </Flex>
            <Progress
              status="active"
              showInfo={false}
              percent={results.length > 0 ? (finished / results.length) * 100 : 0}
            />
          </div>
        )}
        <DataTable<MigrationResult>
          rowKey="key"
          size="small"
          striped
          // 开始后先重新读取来源资源，读完才有列表
          loading={running && results.length === 0}
          columns={columns.filter((column) => !!column)}
          dataSource={
            running
              ? results
              : results.toSorted(
                  (a, b) => resultOrder.indexOf(a.status) - resultOrder.indexOf(b.status),
                )
          }
        />
        {logs.length > 0 && (
          // 倒序排列使滚动条停在最新日志处
          <div className="flex cus-scroll-y max-h-80 flex-col-reverse rounded-md bg-bg-subtle p-3">
            <pre className="m-0 font-mono text-xs break-all whitespace-pre-wrap">
              {logs.join('\n')}
            </pre>
          </div>
        )}
      </Flex>
    </>
  )
}

const formatElapsed = (seconds: number) => {
  const hours = Math.floor(seconds / 3600)
  const minutes = String(Math.floor(seconds / 60) % 60)
  const rest = String(seconds % 60).padStart(2, '0')
  return hours > 0 ? `${hours}:${minutes.padStart(2, '0')}:${rest}` : `${minutes}:${rest}`
}

function MigrationTime({ startedAt, endedAt }: { startedAt: string; endedAt: string | null }) {
  const [now, setNow] = useState(() => Date.now())
  useInterval(() => setNow(Date.now()), endedAt ? undefined : 1000)

  const end = endedAt ? new Date(endedAt).getTime() : now
  const started = formatDateTime(startedAt)
  const elapsed = formatElapsed(
    Math.max(0, Math.round((end - new Date(startedAt).getTime()) / 1000)),
  )

  return (
    <Typography.Text type="secondary">
      {endedAt
        ? `${started} — ${formatDateTime(endedAt)} (${elapsed})`
        : $gettext('%{ started }, running for %{ elapsed }', { started, elapsed })}
    </Typography.Text>
  )
}
