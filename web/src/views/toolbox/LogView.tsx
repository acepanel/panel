import { useQueries } from '@tanstack/react-query'
import { Flex, Spin, Tag, Typography } from 'antd'
import { useState } from 'react'

import toolboxLog from '@/api/panel/toolbox-log'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import RefreshButton from '@/components/system/RefreshButton'
import TableToolbar from '@/components/system/TableToolbar'
import { useResponsive } from '@/hooks/useResponsive'
import { message, modal } from '@/utils/feedback'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

interface LogItem {
  name: string
  /** 合并的项是标识，不是路径 */
  path: string
  size: string
}

interface LogType {
  key: string
  name: string
  description: string
}

interface LogRow {
  key: string
  name: string
  size: string
  detail: string
  /** 只有类别有以下字段 */
  type?: LogType
  loading?: boolean
  error?: Error | null
  onRetry?: () => unknown
  children?: LogRow[]
}

const listKey = ['toolbox-log', 'scan']

const logTypes = (): LogType[] => [
  { key: 'panel', name: $gettext('Panel Logs'), description: $gettext('Panel runtime logs') },
  {
    key: 'cron',
    name: $gettext('Scheduled Task Logs'),
    description: $gettext('Scheduled task execution logs'),
  },
  {
    key: 'website',
    name: $gettext('Website Logs'),
    description: $gettext('Website access and error logs'),
  },
  {
    key: 'mysql',
    name: $gettext('MySQL Logs'),
    description: $gettext('MySQL slow query logs and binary logs'),
  },
  {
    key: 'docker',
    name: $gettext('Docker'),
    description: $gettext('Docker container logs and unused images'),
  },
  {
    key: 'system',
    name: $gettext('System Logs'),
    description: $gettext('System logs and journal logs'),
  },
]

const keyOf = (type: string, path: string) => `${type}:${path}`

/** 后端返回 1.20 GB、1.2G 这样的文字，未使用的镜像只有个数，得到 undefined */
const toBytes = (size: string) => {
  const [, value, unit] = /^([\d.]+)\s*([KMGTP]?)B?$/.exec(size) ?? []
  return value ? Number(value) * 1024 ** ' KMGTP'.indexOf(unit || ' ') : undefined
}

const sumBytes = (items: { size: string }[]) =>
  items.reduce((sum, { size }) => sum + (toBytes(size) ?? 0), 0)

const totalSize = (items: { size: string }[]) => {
  const bytes = sumBytes(items)
  const counts = items.map(({ size }) => size).filter((size) => toBytes(size) === undefined)
  return [(bytes > 0 || counts.length === 0) && formatBytes(bytes), ...counts]
    .filter(Boolean)
    .join(' + ')
}

const compareSize = (a: LogRow, b: LogRow) =>
  sumBytes(b.children ?? [b]) - sumBytes(a.children ?? [a])

export default function LogView() {
  const { isMobile } = useResponsive()
  const types = logTypes()
  const [checked, setChecked] = useState<string[]>([])

  const scans = useQueries({
    queries: types.map(({ key }) => ({
      queryKey: [...listKey, key],
      queryFn: async (): Promise<LogItem[]> => (await muteAlert(() => toolboxLog.scan(key))) ?? [],
    })),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: listKey })

  const groups = types.map((type, index) => {
    const { data: items = [], error, isPending, refetch } = scans[index]!
    const picked = items.filter(({ path }) => checked.includes(keyOf(type.key, path)))
    return { type, items, picked, error, isPending, refetch }
  })
  const picked = groups.flatMap((group) => group.picked)

  const rows = groups.map(({ type, items, error, isPending, refetch }): LogRow => {
    const children = items
      .map(({ name, path, size }) => ({
        key: keyOf(type.key, path),
        name,
        // journal 的写法与其它项不同
        size: totalSize([{ size }]),
        detail: path.startsWith('/') ? path : '',
      }))
      .toSorted(compareSize)
    return {
      key: type.key,
      name: type.name,
      size: items.length > 0 ? totalSize(items) : '-',
      detail: type.description,
      type,
      loading: isPending,
      error,
      onRetry: refetch,
      children: items.length > 0 ? children : undefined,
    }
  })
  // 全部扫描完再排，避免逐个返回时跳动
  if (!groups.some(({ isPending }) => isPending)) rows.sort(compareSize)

  const handleClean = async () => {
    const results = await Promise.all(
      groups
        .filter((group) => group.picked.length > 0)
        .map(async ({ type, picked }) => {
          const paths = picked.map(({ path }) => path)
          try {
            const { cleaned } = await muteAlert(() => toolboxLog.clean(type.key, paths))
            return { bytes: toBytes(cleaned) ?? 0, failed: [], reason: '' }
          } catch (error) {
            const reason = (error as Error).message
            // 部分失败时每项一行，以名称开头，否则整类都没有执行
            const lines = reason.split('\n')
            const failed = picked.filter(({ name }) =>
              lines.some((line) => line.startsWith(`${name}: `)),
            )
            const rest = failed.length > 0 ? failed : picked
            // journal 会保留最近一天，释放多少未知
            const freed = picked.filter(
              (item) => !rest.includes(item) && item.path !== 'system:journal',
            )
            return {
              bytes: sumBytes(freed),
              failed: rest.map(({ path }) => keyOf(type.key, path)),
              reason,
            }
          }
        }),
    )

    const failed = results.flatMap((result) => result.failed)
    const bytes = results.reduce((sum, result) => sum + result.bytes, 0)
    const cleaned =
      bytes > 0
        ? $gettext('Cleaned: %{ size }', { size: formatBytes(bytes) })
        : $gettext('Cleaned successfully')
    setChecked(failed)
    if (failed.length === 0) {
      message.success(cleaned)
    } else {
      modal.error({
        title: $gettext('Failed: %{ count }', { count: failed.length }),
        content: [bytes > 0 && cleaned, ...new Set(results.map(({ reason }) => reason))]
          .filter(Boolean)
          .join('\n'),
        className: 'whitespace-pre-wrap',
      })
    }
    await refresh()
  }

  const columns: DataTableColumn<LogRow>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: 190,
      render: (_, { type, name, children }) =>
        type ? (
          <Flex align="center" gap="small">
            {name}
            {children && <Tag>{children.length}</Tag>}
          </Flex>
        ) : (
          <span className="wrap-anywhere">{name}</span>
        ),
    },
    {
      title: $gettext('Size'),
      key: 'size',
      width: isMobile ? 120 : 170,
      align: 'end',
      render: (_, { size, loading, error, onRetry }) => {
        if (loading) return <Spin size="small" />
        if (error) {
          return (
            <AppButton type="link" size="small" onClick={() => onRetry?.()}>
              {$gettext('Retry')}
            </AppButton>
          )
        }
        return size
      },
    },
    {
      title: $gettext('Details'),
      key: 'detail',
      minWidth: 220,
      render: (_, { detail, error }) => (
        <Typography.Text type={error ? 'danger' : 'secondary'} className="wrap-anywhere">
          {error ? error.message : detail}
        </Typography.Text>
      ),
    },
  ]

  return (
    <>
      <TableToolbar
        extra={
          <RefreshButton loading={scans.some(({ isFetching }) => isFetching)} onClick={refresh} />
        }
      >
        <ConfirmDialog
          type="danger"
          placement="bottomLeft"
          title={`${$gettext('%{count} item(s) selected', { count: picked.length })} (${totalSize(picked)})`}
          content={$gettext(
            'Scan and clean redundant logs to free up disk space. Cleaning is irreversible.',
          )}
          okText={$gettext('Clean')}
          onConfirm={handleClean}
        >
          <AppButton danger disabled={picked.length === 0}>
            {picked.length > 0 ? `${$gettext('Clean')} (${picked.length})` : $gettext('Clean')}
          </AppButton>
        </ConfirmDialog>
        {picked.length > 0 && (
          <Typography.Text type="secondary" className="tabular-nums">
            {totalSize(picked)}
          </Typography.Text>
        )}
      </TableToolbar>
      <DataTable
        rowKey="key"
        size="small"
        columns={columns}
        dataSource={rows}
        expandable={{ expandRowByClick: true }}
        rowSelection={{
          checkStrictly: false,
          selectedRowKeys: groups.flatMap(({ type, picked }) =>
            picked.map(({ path }) => keyOf(type.key, path)),
          ),
          onChange: (_, selected) =>
            setChecked(selected.filter(({ type }) => !type).map(({ key }) => key)),
          getCheckboxProps: ({ type, children }) => ({ disabled: !!type && !children }),
        }}
      />
    </>
  )
}
