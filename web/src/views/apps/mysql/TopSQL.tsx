import { Alert } from 'antd'

import systemctl from '@/api/panel/systemctl'
import SqlDetail from '@/components/common/SqlDetail'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import { SubTabsExtra } from '@/components/system/SubTabs'
import { usePagedTable } from '@/hooks/usePagedTable'
import type { useRemoteSort } from '@/hooks/useRemoteSort'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

interface NumberColumn {
  key: string
  title: string
  width: number
  format?: (value: number) => string
}

interface TopSQLProps {
  api: {
    topSQL: (params: any) => Promise<any>
    enableTopSQL: () => Promise<unknown>
    resetTopSQL: () => Promise<unknown>
  }
  slug: string
  service: string
  sort: ReturnType<typeof useRemoteSort>
  /** 平均时间之后的列 */
  columns: NumberColumn[]
  tips: {
    /** 缺省为总是支持 */
    unsupported?: string
    disabled: string
    pendingRestart: string
  }
}

/** 数据库的 SQL 性能统计，未启用时给出启用和重启的入口 */
export default function TopSQL({ api, slug, service, sort, columns, tips }: TopSQLProps) {
  const { sortParams, sortOrderOf, handleTableChange } = sort
  const { data, items, loading, error, pagination, refresh, reload } = usePagedTable({
    queryKey: [slug, 'topSQL', sortParams],
    queryFn: (page, pageSize) =>
      muteAlert(() => api.topSQL({ page, limit: pageSize, ...sortParams })),
    defaultPageSize: 50,
  })

  const handleEnable = async () => {
    await api.enableTopSQL()
    void refresh()
    message.success($gettext('Enabled, please restart the service to take effect'))
  }

  const handleRestart = async () => {
    await systemctl.restart(service)
    await refresh()
    message.success($gettext('Restarted successfully'))
  }

  const handleReset = async () => {
    await api.resetTopSQL()
    void reload()
    message.success($gettext('Reset successfully'))
  }

  if (error) return <LoadError error={error} onRetry={refresh} />
  if (data?.supported === false) return <Alert showIcon type="warning" title={tips.unsupported} />
  if (data?.enabled === false) {
    return data.pending_restart ? (
      <Alert
        showIcon
        type="warning"
        title={tips.pendingRestart}
        action={
          <AppButton size="small" onClick={handleRestart}>
            {$gettext('Restart')}
          </AppButton>
        }
      />
    ) : (
      <Alert
        showIcon
        type="info"
        title={tips.disabled}
        action={
          <AppButton size="small" type="primary" onClick={handleEnable}>
            {$gettext('Enable')}
          </AppButton>
        }
      />
    )
  }

  const numberColumn = ({
    key,
    title,
    width,
    format = (value) => value.toLocaleString(),
  }: NumberColumn): DataTableColumn<any> => ({
    title,
    key,
    dataIndex: key,
    width,
    align: 'end',
    sorter: true,
    // 不指定排序时后端按总耗时降序
    sortOrder: !sortParams.sort && key === 'total_ms' ? 'descend' : sortOrderOf(key),
    render: format,
  })

  return (
    <>
      <SubTabsExtra>
        <ConfirmDialog
          title={$gettext('Confirm Reset')}
          content={$gettext('Are you sure you want to reset all SQL statistics?')}
          okText={$gettext('Reset')}
          onConfirm={handleReset}
        >
          <AppButton>{$gettext('Reset Statistics')}</AppButton>
        </ConfirmDialog>
        <RefreshButton loading={loading} onClick={refresh} />
      </SubTabsExtra>
      <DataTable
        rowKey="key"
        size="small"
        striped
        scroll={{ y: '60vh' }}
        loading={loading}
        columns={[
          {
            title: 'SQL',
            key: 'query',
            dataIndex: 'query',
            minWidth: 240,
            render: (sql) => <SqlDetail sql={sql} />,
          },
          {
            title: $gettext('Database'),
            key: 'database',
            dataIndex: 'database',
            width: 120,
            ellipsis: true,
          },
          ...[
            { key: 'calls', title: $gettext('Calls'), width: 120 },
            { key: 'total_ms', title: $gettext('Total Time (ms)'), width: 170 },
            { key: 'mean_ms', title: $gettext('Mean Time (ms)'), width: 170 },
            ...columns,
          ].map(numberColumn),
        ]}
        // 语句可能被截断或由不同用户执行，内容会重复
        dataSource={items.map((item, index) => ({ ...item, key: index }))}
        pagination={pagination}
        onChange={handleTableChange}
      />
    </>
  )
}
