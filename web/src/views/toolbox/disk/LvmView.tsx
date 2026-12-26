import { useQuery } from '@tanstack/react-query'
import { Button, Card, Flex, Typography } from 'antd'
import { useState } from 'react'

import disk from '@/api/panel/toolbox-disk'
import DataTable from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions, { type RowAction } from '@/components/system/RowActions'
import { SubTabsExtra } from '@/components/system/SubTabs'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import { refreshDisks } from './devices'
import {
  lvmSize,
  toGB,
  type LogicalVolume,
  type LvmInfo,
  type PhysicalVolume,
  type VolumeGroup,
} from './lvm'
import LvmModal, { type LvmAction } from './LvmModal'

export default function LvmView() {
  const [action, setAction] = useState<LvmAction>()
  const [open, setOpen] = useState(false)
  const { data, error, isLoading, isFetching, refetch } = useQuery<LvmInfo>({
    queryKey: ['toolbox-disk', 'lvmInfo'],
    queryFn: () => muteAlert(() => disk.lvmInfo()),
  })
  const pvs = data?.pvs ?? []
  const vgs = data?.vgs ?? []
  const lvs = data?.lvs ?? []

  const handleAction = (next: LvmAction) => {
    setAction(next)
    setOpen(true)
  }

  const remove = (content: string, send: () => Promise<unknown>, success: string): RowAction =>
    deleteAction({
      content,
      countdown: 5,
      onClick: async () => {
        await send()
        refreshDisks()
        message.success(success)
      },
    })

  const sizeColumn = { width: 120, align: 'end' } as const
  const countColumn = { width: 150, align: 'end' } as const

  return (
    <>
      <SubTabsExtra>
        <RefreshButton loading={isFetching} onClick={refetch} />
      </SubTabsExtra>
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <Flex vertical gap="medium">
          <Card
            title={$gettext('Physical Volumes')}
            extra={
              <Button onClick={() => handleAction({ type: 'pv' })}>{$gettext('Create PV')}</Button>
            }
          >
            <DataTable<PhysicalVolume>
              rowKey="field_0"
              loading={isLoading}
              emptyText={$gettext('No physical volumes')}
              columns={[
                { title: $gettext('Device'), key: 'device', dataIndex: 'field_0', minWidth: 130 },
                {
                  title: $gettext('Size'),
                  key: 'size',
                  ...sizeColumn,
                  render: (_, row) => lvmSize(row.field_2),
                },
                {
                  title: $gettext('Free'),
                  key: 'free',
                  ...sizeColumn,
                  render: (_, row) => lvmSize(row.field_3),
                },
                {
                  title: $gettext('Volume Group'),
                  key: 'group',
                  minWidth: 150,
                  render: (_, row) => row.field_1 || '-',
                },
                {
                  title: $gettext('Actions'),
                  key: 'actions',
                  width: 180,
                  render: (_, { field_0: device, field_1: group }) => (
                    <RowActions
                      actions={[
                        // 属于卷组时系统不允许删除
                        !group &&
                          remove(
                            $gettext(
                              'Are you sure you want to remove the physical volume %{ device }?',
                              { device },
                            ),
                            () => disk.removePV(device),
                            $gettext('Physical volume removed successfully'),
                          ),
                      ]}
                    />
                  ),
                },
              ]}
              dataSource={pvs}
            />
          </Card>
          <Card
            title={$gettext('Volume Groups')}
            extra={
              <Button onClick={() => handleAction({ type: 'vg', pvs })}>
                {$gettext('Create VG')}
              </Button>
            }
          >
            <DataTable<VolumeGroup>
              rowKey="field_0"
              loading={isLoading}
              emptyText={$gettext('No volume groups')}
              columns={[
                { title: $gettext('Name'), key: 'name', dataIndex: 'field_0', minWidth: 130 },
                {
                  title: $gettext('Size'),
                  key: 'size',
                  ...sizeColumn,
                  render: (_, row) => lvmSize(row.field_3),
                },
                {
                  title: $gettext('Free'),
                  key: 'free',
                  ...sizeColumn,
                  render: (_, row) => lvmSize(row.field_4),
                },
                {
                  title: $gettext('Physical Volumes'),
                  key: 'pvs',
                  dataIndex: 'field_1',
                  ...countColumn,
                },
                {
                  title: $gettext('Logical Volumes'),
                  key: 'lvs',
                  dataIndex: 'field_2',
                  ...countColumn,
                },
                {
                  title: $gettext('Actions'),
                  key: 'actions',
                  width: 180,
                  render: (_, group) => (
                    <RowActions
                      actions={[
                        toGB(group.field_4) >= 1 && {
                          key: 'create',
                          label: $gettext('Create LV'),
                          onClick: () => handleAction({ type: 'lv', group }),
                        },
                        remove(
                          $gettext(
                            'Are you sure you want to remove the volume group %{ name }? All logical volumes in this group will be deleted!',
                            { name: group.field_0 },
                          ),
                          () => disk.removeVG(group.field_0),
                          $gettext('Volume group removed successfully'),
                        ),
                      ]}
                    />
                  ),
                },
              ]}
              dataSource={vgs}
            />
          </Card>
          <Card title={$gettext('Logical Volumes')}>
            <DataTable<LogicalVolume>
              rowKey="field_3"
              loading={isLoading}
              emptyText={$gettext('No logical volumes')}
              columns={[
                { title: $gettext('Name'), key: 'name', dataIndex: 'field_0', minWidth: 130 },
                {
                  title: $gettext('Size'),
                  key: 'size',
                  ...sizeColumn,
                  render: (_, row) => lvmSize(row.field_2),
                },
                {
                  title: $gettext('Volume Group'),
                  key: 'group',
                  dataIndex: 'field_1',
                  minWidth: 150,
                },
                {
                  title: $gettext('Path'),
                  key: 'path',
                  minWidth: 240,
                  render: (_, row) => <Typography.Text copyable>{row.field_3}</Typography.Text>,
                },
                {
                  title: $gettext('Actions'),
                  key: 'actions',
                  width: 180,
                  render: (_, volume) => {
                    const group = vgs.find(({ field_0 }) => field_0 === volume.field_1)
                    return (
                      <RowActions
                        actions={[
                          !!group &&
                            toGB(group.field_4) >= 1 && {
                              key: 'extend',
                              label: $gettext('Extend LV'),
                              onClick: () => handleAction({ type: 'extend', volume, group }),
                            },
                          remove(
                            $gettext(
                              'Are you sure you want to remove the logical volume %{ path }? All data on this volume will be lost!',
                              { path: volume.field_3 },
                            ),
                            () => disk.removeLV(volume.field_3),
                            $gettext('Logical volume removed successfully'),
                          ),
                        ]}
                      />
                    )
                  },
                },
              ]}
              dataSource={lvs}
            />
          </Card>
        </Flex>
      )}
      <LvmModal open={open} onOpenChange={setOpen} action={action} />
    </>
  )
}
