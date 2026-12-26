import { PlusOutlined, QuestionCircleOutlined } from '@ant-design/icons'
import { Button, Flex, Tag, Tooltip, Typography } from 'antd'
import { useState } from 'react'

import backup from '@/api/panel/backup'
import BulkDeleteButton from '@/components/system/BulkDeleteButton'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import StackedCell from '@/components/system/StackedCell'
import TableToolbar from '@/components/system/TableToolbar'
import { useBulkDelete } from '@/hooks/useBulkDelete'
import { usePagedTable } from '@/hooks/usePagedTable'
import { useResponsive } from '@/hooks/useResponsive'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import ScheduleModal from '@/views/task/CreateModal'

import { backupListKey, localOnlyTip } from './backups'
import CreateModal from './CreateModal'
import { useBackupTargets } from './hooks/useBackupSources'
import RestoreModal from './RestoreModal'
import UploadModal from './UploadModal'

interface Row {
  key: string
  name: string
  file: any
  group: any
  children?: Row[]
}

// 分组行 key 加 / 后缀以区分文件名
const toRow = (group: any): Row => {
  const [latest] = group.items
  if (group.items.length === 1) return { key: latest.name, name: group.name, file: latest, group }
  return {
    key: `${group.name}/`,
    name: group.name,
    file: latest,
    group,
    children: group.items.map((file: any) => ({ key: file.name, name: file.name, file, group })),
  }
}

export default function ListView({ type }: { type: string }) {
  const { isMobile } = useResponsive()
  const [uploadOpen, setUploadOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [restoreOpen, setRestoreOpen] = useState(false)
  const [restoreRow, setRestoreRow] = useState<Row>()

  const targets = useBackupTargets(type)
  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: [...backupListKey, type],
    queryFn: (page, pageSize) => muteAlert(() => backup.list(type, page, pageSize)),
  })
  const { count, unselect, rowSelection, bulkDelete } = useBulkDelete<string>({
    remove: (file) => backup.delete(type, file),
    queryKey: backupListKey,
    // 勾选分组会级联勾选其下文件
    filter: (key) => !key.endsWith('/'),
  })

  const handleDownload = (file: string) => {
    window.open(`/api/backup/${type}/download?file=${encodeURIComponent(file)}`)
  }

  const handleDelete = async (file: string) => {
    await backup.delete(type, file)
    unselect(file)
    void queryClient.invalidateQueries({ queryKey: backupListKey })
    message.success($gettext('Deleted successfully'))
  }

  // 手机上并入名称列的第二行
  const details: DataTableColumn<Row>[] = [
    {
      title: $gettext('Size'),
      key: 'size',
      width: 140,
      align: 'end',
      render: (_, row) => row.file.size,
    },
    {
      title: $gettext('Time'),
      key: 'time',
      width: 200,
      ellipsis: true,
      render: (_, row) => formatDateTime(row.file.time),
    },
  ]

  const columns: DataTableColumn<Row>[] = [
    {
      title: (
        <Flex align="center" gap="small">
          {$gettext('Name')}
          <Tooltip title={localOnlyTip()}>
            <QuestionCircleOutlined className="cursor-help text-text-secondary" />
          </Tooltip>
        </Flex>
      ),
      key: 'name',
      minWidth: isMobile ? 200 : 280,
      resizable: true,
      render: (_, row) => (
        <StackedCell
          note={
            isMobile && `${formatDateTime(row.file.time, 'YYYY-MM-DD HH:mm')} · ${row.file.size}`
          }
        >
          <Flex align="center" gap="small">
            <Typography.Text ellipsis={{ tooltip: row.name }}>{row.name}</Typography.Text>
            {row.children && <Tag>{row.children.length}</Tag>}
          </Flex>
        </StackedCell>
      ),
    },
    ...(isMobile ? [] : details),
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 230,
      render: (_, row) => (
        <RowActions
          actions={[
            {
              key: 'download',
              label: $gettext('Download'),
              onClick: () => handleDownload(row.file.name),
            },
            {
              key: 'restore',
              label: $gettext('Restore'),
              onClick: () => {
                setRestoreRow(row)
                setRestoreOpen(true)
              },
            },
            // 分组行不提供删除，避免误删整组
            !row.children &&
              deleteAction({ name: row.file.name, onClick: () => handleDelete(row.file.name) }),
          ]}
        />
      ),
    },
  ]

  const createButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
      {$gettext('Create Backup')}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        {createButton}
        <Button onClick={() => setUploadOpen(true)}>{$gettext('Upload Backup')}</Button>
        <Button onClick={() => setScheduleOpen(true)}>{$gettext('Create Scheduled Task')}</Button>
        <BulkDeleteButton count={count} onConfirm={bulkDelete} />
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable
          rowKey="key"
          striped
          loading={loading}
          columns={columns}
          dataSource={items.map(toRow)}
          rowSelection={{ ...rowSelection, checkStrictly: false }}
          pagination={pagination}
          emptyText={localOnlyTip()}
          emptyAction={createButton}
        />
      )}
      <CreateModal open={createOpen} onOpenChange={setCreateOpen} type={type} targets={targets} />
      <RestoreModal
        open={restoreOpen}
        onOpenChange={setRestoreOpen}
        type={type}
        targets={targets}
        group={restoreRow?.group}
        file={restoreRow?.file}
      />
      <ScheduleModal
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
        preset={{ type: 'backup', sub_type: type }}
      />
      <UploadModal open={uploadOpen} onOpenChange={setUploadOpen} type={type} />
    </>
  )
}
