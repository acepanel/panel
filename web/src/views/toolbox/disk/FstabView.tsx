import { useQuery } from '@tanstack/react-query'

import disk from '@/api/panel/toolbox-disk'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import { SubTabsExtra } from '@/components/system/SubTabs'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { openInFiles } from '@/utils/navigation'

import { refreshDisks } from './devices'

interface FstabEntry {
  device: string
  mount_point: string
  fs_type: string
  options: string
}

export default function FstabView() {
  const { data, error, isLoading, isFetching, refetch } = useQuery<FstabEntry[] | null>({
    queryKey: ['toolbox-disk', 'fstabList'],
    queryFn: () => muteAlert(() => disk.fstabList()),
  })

  const handleDelete = async (mountPoint: string) => {
    await disk.fstabDelete(mountPoint)
    refreshDisks()
    message.success($gettext('Fstab entry removed successfully'))
  }

  const columns: DataTableColumn<FstabEntry>[] = [
    {
      title: $gettext('Mount Point'),
      key: 'mount_point',
      minWidth: 160,
      ellipsis: true,
      render: (_, { mount_point: path }) =>
        path.startsWith('/') ? <a onClick={() => openInFiles(path)}>{path}</a> : path,
    },
    { title: $gettext('FS'), key: 'fs_type', dataIndex: 'fs_type', width: 110 },
    {
      title: $gettext('Device'),
      key: 'device',
      dataIndex: 'device',
      minWidth: 320,
      ellipsis: true,
    },
    {
      title: $gettext('Options'),
      key: 'options',
      dataIndex: 'options',
      minWidth: 200,
      ellipsis: true,
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 100,
      render: (_, { mount_point: mountPoint }) => (
        <RowActions
          actions={[
            mountPoint !== '/' &&
              deleteAction({
                content: $gettext(
                  'Are you sure you want to remove the fstab entry for %{ mountPoint }? This will prevent auto-mount on boot.',
                  { mountPoint },
                ),
                onClick: () => handleDelete(mountPoint),
              }),
          ]}
        />
      ),
    },
  ]

  return (
    <>
      <SubTabsExtra>
        <RefreshButton loading={isFetching} onClick={refetch} />
      </SubTabsExtra>
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <DataTable
          // 交换分区的挂载点都是 none
          rowKey={(row) => `${row.device}:${row.mount_point}`}
          loading={isLoading}
          columns={columns}
          dataSource={data ?? []}
          emptyText={$gettext('No fstab entries')}
        />
      )}
    </>
  )
}
