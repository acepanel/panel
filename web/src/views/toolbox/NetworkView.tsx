import { Flex, Select, Tag, Typography } from 'antd'
import { useState } from 'react'

import toolboxNetwork from '@/api/panel/toolbox-network'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import SearchInput from '@/components/system/SearchInput'
import SubTabs, { SubTabsExtra } from '@/components/system/SubTabs'
import { usePagedTable } from '@/hooks/usePagedTable'
import { useRemoteSort } from '@/hooks/useRemoteSort'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { toOptions } from '@/utils/options'

import InterfaceView from './network/InterfaceView'
import ProcessDetailModal from './process/ProcessDetailModal'

const stateOptions = toOptions([
  'LISTEN',
  'ESTABLISHED',
  'TIME_WAIT',
  'CLOSE_WAIT',
  'SYN_SENT',
  'SYN_RECV',
  'FIN_WAIT1',
  'FIN_WAIT2',
  'LAST_ACK',
  'CLOSING',
  'NONE',
])

// 标签行可能换行，由整块定高，表格占满剩余部分
const fillClass =
  'h-[calc(100dvh-15.5rem)] min-h-100 max-md:h-[calc(100dvh-13rem)] [&_:is(.ant-tabs-body,.ant-tabs-content)]:h-full'

export default function NetworkView() {
  const [tab, setTab] = useState('connections')

  return (
    <SubTabs
      activeKey={tab}
      onChange={setTab}
      // 切换时保留筛选条件和网卡变更的倒计时
      keepMounted
      className={tab === 'connections' ? fillClass : undefined}
      items={[
        {
          key: 'connections',
          label: $gettext('Network Connections'),
          children: <ConnectionView />,
        },
        { key: 'interfaces', label: $gettext('Network Interfaces'), children: <InterfaceView /> },
      ]}
    />
  )
}

function ConnectionView() {
  const { sortParams, sortOrderOf, handleTableChange } = useRemoteSort()
  const [states, setStates] = useState<string[]>([])
  const [process, setProcess] = useState('')
  const [port, setPort] = useState('')
  const [detailOpen, setDetailOpen] = useState(false)
  const [detailItem, setDetailItem] = useState<any>()

  // 纯数字按 PID 查
  const isPid = /^\d+$/.test(process)
  const params = {
    ...sortParams,
    state: states.join(',') || undefined,
    pid: isPid ? process : undefined,
    process: isPid ? undefined : process || undefined,
    port: port || undefined,
  }
  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: ['toolbox-network', 'list', params],
    queryFn: (page, pageSize) =>
      muteAlert(() => toolboxNetwork.list({ page, limit: pageSize, ...params })),
    defaultPageSize: 50,
    pageSizes: [50, 100, 200, 500],
  })

  const handleDetail = (row: any) => {
    setDetailItem(row)
    setDetailOpen(true)
  }

  // 虚拟滚动时三个不定宽列平分剩余空间，最小宽度须一致
  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Process'),
      key: 'process',
      minWidth: 200,
      resizable: true,
      sorter: true,
      sortOrder: sortOrderOf('process'),
      render: (_, row) =>
        row.pid ? (
          <Flex gap="small">
            <a className="truncate" onClick={() => handleDetail(row)}>
              {row.process || '-'}
            </a>
            <Typography.Text type="secondary" className="tabular-nums">
              {row.pid}
            </Typography.Text>
          </Flex>
        ) : (
          '-'
        ),
    },
    {
      title: $gettext('Protocol'),
      key: 'type',
      dataIndex: 'type',
      width: 105,
      sorter: true,
      sortOrder: sortOrderOf('type'),
    },
    {
      title: $gettext('Local Address'),
      key: 'local',
      dataIndex: 'local',
      minWidth: 200,
      ellipsis: true,
      className: 'tabular-nums',
    },
    {
      title: $gettext('Remote Address'),
      key: 'remote',
      dataIndex: 'remote',
      minWidth: 200,
      ellipsis: true,
      className: 'tabular-nums',
    },
    {
      title: $gettext('Status'),
      key: 'state',
      width: 130,
      render: (_, row) => (
        <Tag color={row.state === 'LISTEN' ? 'green' : undefined}>{row.state}</Tag>
      ),
    },
  ]

  return (
    <div className="flex h-full flex-col">
      <SubTabsExtra>
        <Select
          mode="multiple"
          className="md:w-56"
          allowClear
          maxTagCount="responsive"
          placeholder={$gettext('Filter by status')}
          options={stateOptions}
          value={states}
          onChange={setStates}
        />
        {/* 切到网络接口时会卸载，回来后填回原值 */}
        <SearchInput
          className="md:w-52"
          defaultValue={process}
          placeholder={$gettext('Search by PID or name')}
          onSearch={setProcess}
        />
        <SearchInput
          className="md:w-36"
          defaultValue={port}
          placeholder={$gettext('Search port')}
          onSearch={setPort}
        />
        <RefreshButton loading={loading} onClick={refresh} />
      </SubTabsExtra>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable
          rowKey="key"
          size="small"
          striped
          virtual
          fill
          loading={loading}
          columns={columns}
          // 端口复用时会有内容完全相同的连接
          dataSource={items.map((item, index) => ({ ...item, key: index }))}
          pagination={pagination}
          onChange={handleTableChange}
        />
      )}
      <ProcessDetailModal
        open={detailOpen}
        onOpenChange={setDetailOpen}
        pid={detailItem?.pid}
        name={detailItem?.process}
      />
    </div>
  )
}
