import { PlusOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Button } from 'antd'
import { useState } from 'react'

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
import FstabModal, { type FstabEntry } from './FstabModal'

export default function FstabView() {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<FstabEntry>()
  const { data, error, isLoading, isFetching, refetch } = useQuery<FstabEntry[] | null>({
    queryKey: ['toolbox-disk', 'fstabList'],
    queryFn: () => muteAlert(() => disk.fstabList()),
  })

  const handleEdit = (entry?: FstabEntry) => {
    setEditing(entry)
    setOpen(true)
  }

  const handleDelete = async (entry: FstabEntry) => {
    await disk.fstabDelete(entry.device, entry.mount_point)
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
      width: 130,
      render: (_, entry) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => handleEdit(entry) },
            entry.mount_point !== '/' &&
              deleteAction({
                content: $gettext(
                  'Are you sure you want to remove the fstab entry for %{ mountPoint }? This will prevent auto-mount on boot.',
                  { mountPoint: entry.mount_point },
                ),
                onClick: () => handleDelete(entry),
              }),
          ]}
        />
      ),
    },
  ]

  const createButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => handleEdit()}>
      {$gettext('Add Mount')}
    </Button>
  )

  return (
    <>
      <SubTabsExtra>
        {createButton}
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
          emptyAction={createButton}
        />
      )}
      <FstabModal open={open} onOpenChange={setOpen} entry={editing} />
    </>
  )
}
