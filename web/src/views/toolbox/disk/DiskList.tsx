import { useQuery } from '@tanstack/react-query'
import { Button, Card, Empty, Flex, Progress, Tag, Typography } from 'antd'
import { useState } from 'react'

import disk from '@/api/panel/toolbox-disk'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadState from '@/components/system/LoadState'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import { SubTabsExtra } from '@/components/system/SubTabs'
import { useResponsive } from '@/hooks/useResponsive'
import { message } from '@/utils/feedback'
import { formatBytes } from '@/utils/file'
import { $gettext, $pgettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { openInFiles } from '@/utils/navigation'

import DeviceModal, { type DeviceAction } from './DeviceModal'
import {
  isDisk,
  isIdle,
  isInitializable,
  isMountable,
  isSystemDisk,
  listKey,
  mediaOf,
  refreshDisks,
  type BlockDevice,
  type DiskListData,
} from './devices'

type OpenAction = (action: DeviceAction) => void

export default function DiskList() {
  const [action, setAction] = useState<DeviceAction>()
  const [open, setOpen] = useState(false)
  const { data, error, isFetching, refetch } = useQuery<DiskListData>({
    queryKey: listKey,
    queryFn: () => muteAlert(() => disk.list()),
  })
  const disks = (data?.disks ?? []).filter(isDisk)

  const handleAction: OpenAction = (next) => {
    setAction(next)
    setOpen(true)
  }

  const content = () => {
    if (error || !data) return <LoadState error={error} onRetry={refetch} />
    if (disks.length === 0) return <Empty description={$gettext('No disks found')} />
    return (
      <Flex vertical gap="medium">
        {disks.map((item) => (
          <DiskCard key={item.name} item={item} df={data.df ?? {}} onAction={handleAction} />
        ))}
      </Flex>
    )
  }

  return (
    <>
      <SubTabsExtra>
        <RefreshButton loading={isFetching} onClick={refetch} />
      </SubTabsExtra>
      {content()}
      <DeviceModal open={open} onOpenChange={setOpen} action={action} onNext={setAction} />
    </>
  )
}

interface DiskCardProps {
  item: BlockDevice
  df: NonNullable<DiskListData['df']>
  onAction: OpenAction
}

function DiskCard({ item, df, onAction }: DiskCardProps) {
  const { isMobile } = useResponsive()
  const system = isSystemDisk(item)
  const media = mediaOf(item)
  const blank = isIdle(item) && !item.fstype
  const count = (item.children ?? []).filter(({ type }) => type === 'part').length
  const summary = [
    item.model,
    formatBytes(item.size),
    $gettext('%{ count } partitions', { count }),
  ].filter(Boolean)

  const handleUmount = async (path: string) => {
    await disk.umount(path)
    refreshDisks()
    message.success($gettext('Unmounted successfully'))
  }

  const mountPoint = (device: BlockDevice) => {
    const { mountpoint } = device
    if (mountpoint?.startsWith('/')) {
      return (
        <a className="break-all" onClick={() => openInFiles(mountpoint)}>
          {mountpoint}
        </a>
      )
    }
    return mountpoint || (isIdle(device) ? <Tag>{$gettext('Not Mounted')}</Tag> : '-')
  }

  const usage = ({ mountpoint, size }: BlockDevice) => {
    const used = mountpoint && df[mountpoint]
    if (!used) return formatBytes(size)
    return (
      <Flex vertical>
        <Flex wrap justify="space-between" className="gap-x-2">
          <span>
            {formatBytes(used.used)} / {formatBytes(size)}
          </span>
          <Typography.Text type="secondary" className="max-md:text-xs">
            {$gettext('Available')} {formatBytes(used.avail)}
          </Typography.Text>
        </Flex>
        <Progress
          // 缺省在 100% 时显示对勾而不是数值
          status="normal"
          size="small"
          percent={parseInt(used.percent)}
          strokeColor={usageColor(parseInt(used.percent))}
        />
      </Flex>
    )
  }

  const columns: DataTableColumn<Volume>[] = [
    {
      title: $gettext('Device'),
      key: 'name',
      minWidth: isMobile ? 110 : 200,
      render: (_, { device, depth }) => (
        <div style={{ paddingInlineStart: `${depth * 1.25}rem` }}>
          <Flex wrap align="center" className="gap-x-2">
            <span className="break-all">{device.name}</span>
            {device.type !== 'part' && device.type !== 'disk' && (
              <Typography.Text type="secondary" className="text-xs">
                {device.type}
              </Typography.Text>
            )}
          </Flex>
          {isMobile && (
            <Flex wrap align="center" className="gap-x-2 text-xs">
              {device.fstype && <span className="text-text-secondary">{device.fstype}</span>}
              {(device.mountpoint || isIdle(device)) && mountPoint(device)}
            </Flex>
          )}
        </div>
      ),
    },
    ...(isMobile
      ? []
      : [
          {
            title: $gettext('FS'),
            key: 'fstype',
            width: 160,
            render: (_: unknown, { device }: Volume) => device.fstype || '-',
          },
          {
            title: $gettext('Mount Point'),
            key: 'mountpoint',
            minWidth: 140,
            render: (_: unknown, { device }: Volume) => mountPoint(device),
          },
        ]),
    {
      title: `${$gettext('Used')} / ${$gettext('Size')}`,
      key: 'usage',
      className: 'tabular-nums max-md:text-xs',
      minWidth: isMobile ? 150 : 260,
      render: (_, { device }) => usage(device),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 140,
      render: (_, { device }) => (
        <RowActions
          actions={[
            isMountable(device) && {
              key: 'mount',
              label: $gettext('Mount'),
              onClick: () => onAction({ type: 'mount', device }),
            },
            !!device.mountpoint?.startsWith('/') &&
              !system && {
                key: 'umount',
                label: $gettext('Unmount'),
                confirm: {
                  title: `${$gettext('Unmount')} - ${device.mountpoint}`,
                  content: $gettext('Are you sure you want to unmount this partition?'),
                  okText: $gettext('Unmount'),
                },
                onClick: () => handleUmount(device.mountpoint!),
              },
            // 没有分区的整盘由初始化处理
            isIdle(device) &&
              device.type !== 'disk' &&
              !system && {
                key: 'format',
                label: $pgettext('disk action', 'Format'),
                danger: true,
                onClick: () => onAction({ type: 'format', device }),
              },
          ]}
        />
      ),
    },
  ]

  return (
    <Card
      title={
        <Flex align="center" gap="small">
          {item.name}
          {system && <Tag className="font-normal">{$gettext('System Disk')}</Tag>}
          {media && <Tag className="font-normal">{media}</Tag>}
        </Flex>
      }
      extra={
        isInitializable(item) && (
          <Button onClick={() => onAction({ type: 'init', device: item })}>
            {$gettext('Initialize')}
          </Button>
        )
      }
    >
      <Flex vertical gap="medium">
        <Typography.Text type="secondary">{summary.join(' · ')}</Typography.Text>
        {!blank && (
          <DataTable
            rowKey="key"
            // 手机上按默认间距会折行
            size={isMobile ? 'small' : undefined}
            columns={columns}
            dataSource={flatten(item)}
          />
        )}
      </Flex>
    </Card>
  )
}

interface Volume {
  key: string
  depth: number
  device: BlockDevice
}

/** 分区与其下的 LVM、RAID 逐层缩进，没有子设备的盘自成一行 */
const flatten = (disk: BlockDevice): Volume[] => {
  const walk = (devices: BlockDevice[], parent: string, depth: number): Volume[] =>
    devices.flatMap((device) => {
      const key = `${parent}/${device.name}`
      return [{ key, depth, device }, ...walk(device.children ?? [], key, depth + 1)]
    })
  return walk(disk.children?.length ? disk.children : [disk], '', 0)
}

const usageColor = (percent: number) => {
  if (percent > 90) return 'var(--color-error-solid)'
  if (percent > 70) return 'var(--color-warning-solid)'
  return 'var(--color-success-solid)'
}
