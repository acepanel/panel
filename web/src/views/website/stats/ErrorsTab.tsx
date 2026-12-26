import { Descriptions, Select, Tag, Typography } from 'antd'
import { useContext } from 'react'

import website from '@/api/panel/website'
import type { DataTableColumn } from '@/components/system/DataTable'
import { SubTabsExtra } from '@/components/system/SubTabs'
import { formatDateTime } from '@/utils/common'
import { $gettext } from '@/utils/gettext'

import { StatContext } from './statContext'
import StatTable from './StatTable'
import { errorCodes } from './statusCodes'
import { useStatQuery } from './useStatQuery'

export default function ErrorsTab() {
  const { errorStatus, setErrorStatus } = useContext(StatContext)

  const { loading, items, error, refresh, pagination } = useStatQuery({
    queryKey: ['statErrors', errorStatus],
    queryFn: ({ start, end, sites, page, limit }) =>
      website.statErrors(start, end, sites, errorStatus || undefined, page, limit),
  })

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Status Code'),
      key: 'status',
      dataIndex: 'status',
      width: 110,
      render: (code) => <Tag color={code >= 500 ? 'red' : 'orange'}>{code}</Tag>,
    },
    { title: 'URI', key: 'uri', dataIndex: 'uri', minWidth: 240, ellipsis: true },
    { title: $gettext('Method'), key: 'method', dataIndex: 'method', width: 100 },
    { title: 'IP', key: 'ip', dataIndex: 'ip', width: 160, ellipsis: true },
    {
      title: $gettext('Time'),
      key: 'created_at',
      dataIndex: 'created_at',
      width: 180,
      className: 'tabular-nums',
      render: (time) => formatDateTime(time),
    },
    { title: $gettext('Site'), key: 'site', dataIndex: 'site', width: 140, ellipsis: true },
  ]

  return (
    <>
      <SubTabsExtra>
        <Select
          className="w-40"
          classNames={{ prefix: 'text-text-secondary' }}
          prefix={$gettext('Status Code')}
          value={errorStatus}
          onChange={setErrorStatus}
          options={[
            { label: $gettext('All'), value: 0 },
            ...Object.entries(errorCodes).map(([label, codes]) => ({
              label,
              options: codes.map((code) => ({ label: String(code), value: code })),
            })),
          ]}
        />
      </SubTabsExtra>
      <StatTable
        rowKey="id"
        error={error}
        onRetry={refresh}
        loading={loading}
        columns={columns}
        dataSource={items}
        pagination={pagination}
        expandable={{
          expandRowByClick: true,
          expandedRowRender: (row) => <ErrorDetail row={row} />,
        }}
      />
    </>
  )
}

function ErrorDetail({ row }: { row: any }) {
  return (
    <Descriptions
      size="small"
      column={1}
      items={[
        {
          key: 'uri',
          label: 'URI',
          children: (
            <Typography.Text copyable className="break-all">
              {row.uri}
            </Typography.Text>
          ),
        },
        {
          key: 'ua',
          label: 'User-Agent',
          children: row.ua ? (
            <Typography.Text copyable className="break-all">
              {row.ua}
            </Typography.Text>
          ) : (
            '-'
          ),
        },
        {
          key: 'body',
          label: $gettext('Request Body'),
          children: row.body ? (
            <pre className="m-0 cus-scroll-y max-h-75 font-mono text-xs break-all whitespace-pre-wrap">
              {row.body}
            </pre>
          ) : (
            <Typography.Text type="secondary">{$gettext('No request body')}</Typography.Text>
          ),
        },
      ]}
    />
  )
}
