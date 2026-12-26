import { useQuery } from '@tanstack/react-query'
import { Descriptions, Empty, Tabs, Tag, Typography } from 'antd'

import process from '@/api/panel/process'
import AppModal from '@/components/system/AppModal'
import DataTable from '@/components/system/DataTable'
import LoadState from '@/components/system/LoadState'
import { formatDateTime } from '@/utils/common'
import { formatBytes, formatPercent } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { openInFiles } from '@/utils/navigation'

import ProcessStatus from './ProcessStatus'

interface ProcessDetailModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  pid: number
  name: string
}

export default function ProcessDetailModal({
  open,
  onOpenChange,
  pid,
  name,
}: ProcessDetailModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      fill
      mask={{ closable: true }}
      title={`${$gettext('Process Details')} - ${name} (${pid})`}
    >
      <Content pid={pid} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

function Content({ pid, onClose }: { pid: number; onClose: () => void }) {
  const { data, error, refetch } = useQuery({
    queryKey: ['process', 'detail', pid],
    queryFn: () => muteAlert(() => process.detail(pid)),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />

  const files: any[] = data.open_files ?? []
  const envs: string[] = data.envs ?? []
  const connections: any[] = data.connections ?? []

  return (
    <Tabs
      destroyOnHidden
      more={{ trigger: ['click'] }}
      items={[
        {
          key: 'basic',
          label: $gettext('Basic Info'),
          children: <BasicInfo data={data} onClose={onClose} />,
        },
        {
          key: 'files',
          label: `${$gettext('Open Files')} (${files.length})`,
          children: <OpenFiles files={files} />,
        },
        {
          key: 'env',
          label: `${$gettext('Environment Variables')} (${envs.length})`,
          children: <Environment envs={envs} />,
        },
        {
          key: 'connections',
          label: `${$gettext('Network Connections')} (${connections.length})`,
          children: <Connections connections={connections} />,
        },
      ]}
    />
  )
}

function BasicInfo({ data, onClose }: { data: any; onClose: () => void }) {
  const openCwd = () => {
    onClose()
    openInFiles(data.cwd)
  }

  return (
    <Descriptions
      bordered
      size="small"
      column={{ xs: 1, md: 2 }}
      classNames={{ label: 'whitespace-nowrap md:w-36' }}
      items={[
        {
          key: 'status',
          label: $gettext('Status'),
          children: <ProcessStatus status={data.status} />,
        },
        { key: 'username', label: $gettext('User'), children: data.username || '-' },
        { key: 'cpu', label: 'CPU', children: `${formatPercent(data.cpu)}%` },
        { key: 'num_threads', label: $gettext('Threads'), children: data.num_threads },
        { key: 'rss', label: $gettext('Memory (RSS)'), children: formatBytes(data.rss) },
        { key: 'vms', label: $gettext('Virtual Memory'), children: formatBytes(data.vms) },
        { key: 'swap', label: $gettext('Swap'), children: formatBytes(data.swap) },
        { key: 'ppid', label: $gettext('Parent PID'), children: data.ppid },
        { key: 'disk_read', label: $gettext('Disk Read'), children: formatBytes(data.disk_read) },
        {
          key: 'disk_write',
          label: $gettext('Disk Write'),
          children: formatBytes(data.disk_write),
        },
        {
          key: 'start_time',
          label: $gettext('Start Time'),
          span: 'filled',
          children: formatDateTime(data.start_time),
        },
        {
          key: 'exe',
          label: $gettext('Executable Path'),
          span: 'filled',
          children: <LongText text={data.exe} />,
        },
        {
          key: 'cwd',
          label: $gettext('Working Directory'),
          span: 'filled',
          children: data.cwd ? (
            <a className="wrap-anywhere" onClick={openCwd}>
              {data.cwd}
            </a>
          ) : (
            '-'
          ),
        },
        {
          key: 'cmd_line',
          label: $gettext('Command Line'),
          span: 'filled',
          children: <LongText text={data.cmd_line} />,
        },
      ]}
    />
  )
}

/** 宽度为 0 才不会撑开描述列表 */
function LongText({ text }: { text?: string }) {
  if (!text) return '-'
  return (
    <Typography.Paragraph
      copyable
      className="mb-0 w-0 min-w-full wrap-anywhere"
      ellipsis={{ rows: 2, expandable: 'collapsible' }}
    >
      {text}
    </Typography.Paragraph>
  )
}

const empty = (description: string) => <Empty description={description} />

function OpenFiles({ files }: { files: any[] }) {
  if (files.length === 0) return empty($gettext('No open files'))
  return (
    <pre className="font-mono text-xs wrap-anywhere whitespace-pre-wrap">
      {files.map(({ path }) => path).join('\n')}
    </pre>
  )
}

function Environment({ envs }: { envs: string[] }) {
  if (envs.length === 0) return empty($gettext('No environment variables'))
  return (
    <DataTable
      size="small"
      rowKey="key"
      columns={[
        {
          title: $gettext('Name'),
          key: 'name',
          dataIndex: 'name',
          minWidth: 130,
          className: 'font-mono wrap-anywhere',
        },
        {
          title: $gettext('Value'),
          key: 'value',
          dataIndex: 'value',
          minWidth: 200,
          className: 'font-mono wrap-anywhere',
        },
      ]}
      dataSource={envs.map((env, key) => {
        const [name, ...rest] = env.split('=')
        return { key, name, value: rest.join('=') }
      })}
    />
  )
}

const formatAddress = (address: any) => `${address?.ip || '*'}:${address?.port || '*'}`

function Connections({ connections }: { connections: any[] }) {
  if (connections.length === 0) return empty($gettext('No network connections'))
  return (
    <DataTable
      size="small"
      rowKey="key"
      columns={[
        {
          title: $gettext('Local Address'),
          key: 'local',
          minWidth: 160,
          className: 'wrap-anywhere',
          render: (_, { localaddr }) => formatAddress(localaddr),
        },
        {
          title: $gettext('Remote Address'),
          key: 'remote',
          minWidth: 160,
          className: 'wrap-anywhere',
          render: (_, { remoteaddr }) => formatAddress(remoteaddr),
        },
        {
          title: $gettext('Status'),
          key: 'status',
          width: 130,
          render: (_, { status }) => (
            <Tag color={status === 'LISTEN' ? 'green' : undefined}>{status || 'UNKNOWN'}</Tag>
          ),
        },
      ]}
      dataSource={connections.map((connection, key) => ({ ...connection, key }))}
      pagination={{ defaultPageSize: 100, showSizeChanger: false, hideOnSinglePage: true }}
    />
  )
}
