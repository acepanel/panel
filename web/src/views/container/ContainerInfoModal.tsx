import { useQuery } from '@tanstack/react-query'
import { Badge, Card, Descriptions, Empty, Flex, Tabs, Tag, Typography } from 'antd'

import container from '@/api/panel/container'
import CommonEditor from '@/components/common/CommonEditor'
import TagList from '@/components/common/TagList'
import AppModal from '@/components/system/AppModal'
import DataTable from '@/components/system/DataTable'
import LoadState from '@/components/system/LoadState'
import { formatDateTime } from '@/utils/common'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import { containerStatus } from './containerStatus'

interface ContainerInfoModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  containerId: string
  name: string
}

export default function ContainerInfoModal({
  open,
  onOpenChange,
  containerId,
  name,
}: ContainerInfoModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      fill
      mask={{ closable: true }}
      title={`${$gettext('Container Info')} - ${name}`}
    >
      <Content containerId={containerId} />
    </AppModal>
  )
}

function Content({ containerId }: { containerId: string }) {
  const {
    data: info,
    error,
    refetch,
  } = useQuery({
    queryKey: ['container', 'containerInspect', containerId],
    queryFn: () => muteAlert(() => container.containerInspect(containerId)),
  })
  if (!info) return <LoadState error={error} onRetry={refetch} />

  return (
    <Tabs
      destroyOnHidden
      more={{ trigger: ['click'] }}
      items={[
        { key: 'basic', label: $gettext('Basic Info'), children: <BasicInfo info={info} /> },
        {
          key: 'raw',
          label: $gettext('Raw Output'),
          children: (
            <CommonEditor
              readOnly
              lang="json"
              height="100%"
              value={JSON.stringify(info, null, 2)}
            />
          ),
        },
      ]}
    />
  )
}

const formatTime = (time?: string) =>
  !time || time.startsWith('0001-') ? '-' : formatDateTime(time)

/** 端口映射，未发布的只显示容器端口 */
const portsOf = (info: any): string[] =>
  Object.entries<any[] | null>(info.NetworkSettings?.Ports ?? {}).flatMap(([port, bindings]) =>
    bindings
      ? bindings.map(({ HostIp, HostPort }) => `${HostIp ? `${HostIp}:` : ''}${HostPort}->${port}`)
      : port,
  )

const mono = (text: string) => <span className="font-mono wrap-anywhere">{text}</span>

function BasicInfo({ info }: { info: any }) {
  const networks = Object.entries<any>(info.NetworkSettings?.Networks ?? {}).map(
    ([name, { IPAddress }]) => `${name}: ${IPAddress || '-'}`,
  )
  const command = [...(info.Config?.Entrypoint ?? []), ...(info.Config?.Cmd ?? [])].join(' ')
  const envs: string[] = info.Config?.Env ?? []
  const labels = Object.entries(info.Config?.Labels ?? {}).map(([key, value]) => `${key}=${value}`)

  return (
    <Flex vertical gap="medium">
      <Descriptions
        bordered
        size="small"
        column={{ xs: 1, md: 2 }}
        classNames={{ label: 'md:w-48 md:whitespace-nowrap' }}
        items={[
          {
            key: 'name',
            label: $gettext('Container Name'),
            children: info.Name.replace(/^\//, ''),
          },
          {
            key: 'id',
            label: $gettext('Container ID'),
            children: <Typography.Text copyable>{info.Id.slice(0, 12)}</Typography.Text>,
          },
          {
            key: 'image',
            label: $gettext('Image'),
            span: 'filled',
            children: info.Config?.Image || '-',
          },
          {
            key: 'status',
            label: $gettext('Status'),
            children: (
              <Badge
                {...containerStatus(info.State?.Status, {
                  exitCode: info.State?.ExitCode,
                  unhealthy: info.State?.Health?.Status === 'unhealthy',
                })}
              />
            ),
          },
          { key: 'created', label: $gettext('Created At'), children: formatTime(info.Created) },
          {
            key: 'started',
            label: $gettext('Started At'),
            children: formatTime(info.State?.StartedAt),
          },
          {
            key: 'restart',
            label: $gettext('Restart Policy'),
            children: info.HostConfig?.RestartPolicy?.Name || 'no',
          },
          {
            key: 'privileged',
            label: $gettext('Privileged'),
            children: info.HostConfig?.Privileged ? $gettext('Yes') : $gettext('No'),
          },
          {
            key: 'network',
            label: $gettext('Network'),
            span: 'filled',
            children: <TagList items={networks} fallback={info.HostConfig?.NetworkMode || '-'} />,
          },
          {
            key: 'ports',
            label: $gettext('Ports (Host->Container)'),
            span: 'filled',
            children: <TagList items={portsOf(info)} />,
          },
          {
            key: 'command',
            label: $gettext('Command'),
            span: 'filled',
            children: mono(command || '-'),
          },
        ]}
      />
      <Card title={$gettext('Mounts')}>
        <Mounts mounts={info.Mounts ?? []} />
      </Card>
      <Card title={$gettext('Environment Variables')}>
        {envs.length > 0 ? (
          <Lines items={envs} />
        ) : (
          <Empty description={$gettext('No environment variables')} />
        )}
      </Card>
      {labels.length > 0 && (
        <Card title={$gettext('Labels')}>
          <Lines items={labels} />
        </Card>
      )}
    </Flex>
  )
}

function Lines({ items }: { items: string[] }) {
  return (
    <div className="flex flex-col gap-0.5 font-mono wrap-anywhere">
      {items.map((item) => (
        <span key={item}>{item}</span>
      ))}
    </div>
  )
}

function Mounts({ mounts }: { mounts: any[] }) {
  if (mounts.length === 0) {
    return <Empty description={$gettext('No mounts')} />
  }
  return (
    <DataTable
      size="small"
      rowKey="Destination"
      dataSource={mounts}
      columns={[
        {
          title: $gettext('Type'),
          key: 'type',
          width: 100,
          render: (_, mount) => <Tag>{mount.Type}</Tag>,
        },
        {
          title: $gettext('Host Path / Volume'),
          key: 'source',
          minWidth: 200,
          render: (_, mount) => mono(mount.Type === 'volume' ? mount.Name : mount.Source),
        },
        {
          title: $gettext('Container Path'),
          key: 'destination',
          minWidth: 200,
          render: (_, mount) => mono(mount.Destination),
        },
        {
          title: $gettext('Mode'),
          key: 'mode',
          width: 120,
          render: (_, mount) => (
            <Tag>{mount.RW ? $gettext('Read-Write') : $gettext('Read-Only')}</Tag>
          ),
        },
      ]}
    />
  )
}
