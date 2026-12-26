import { useQuery } from '@tanstack/react-query'
import { Button, Form, Tag, Typography } from 'antd'
import { useState } from 'react'

import container from '@/api/panel/container'
import PathPicker from '@/components/common/PathPicker'
import AppModal from '@/components/system/AppModal'
import BulkDeleteButton from '@/components/system/BulkDeleteButton'
import type { DataTableColumn } from '@/components/system/DataTable'
import ModalFooter from '@/components/system/ModalFooter'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'
import { notifyTaskSubmitted } from '@/utils/task'

import { useResourceList } from './hooks/useResourceList'
import ImagePullModal, { type PullModel } from './ImagePullModal'
import PruneButton from './PruneButton'
import ResourceTable from './ResourceTable'

const listKey = ['container', 'imageList']

const shortId = (id: string) => id.replace('sha256:', '').slice(0, 12)

/** 没有标签的镜像用 ID 称呼 */
const imageName = (row: any): string => row.repo_tags?.join(', ') || shortId(row.id)

export default function ImageView() {
  const [pullOpen, setPullOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [exportRow, setExportRow] = useState<any>()

  const { items, error, refreshProps, tableProps, bulkDeleteProps, deleteAction } = useResourceList(
    {
      queryKey: listKey,
      fetch: container.imageList,
      remove: container.imageRemove,
    },
  )

  // Docker 的旧存储驱动不统计使用镜像的容器，返回 -1，改由容器列表得出
  const { data: containers } = useQuery({
    queryKey: ['container', 'containerList', 1, 10000],
    queryFn: () => container.containerList(1, 10000),
    enabled: items.some((row) => row.containers < 0),
  })
  const countContainers = (row: any): number | undefined =>
    row.containers < 0
      ? containers?.items.filter((item: any) => item.image_id === row.id).length
      : row.containers

  const handlePulled = () => {
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Pull successful'))
  }

  const handleBackground = async ({ name, auth, username, password }: PullModel) => {
    await container.imagePull({ name, background: true, auth, username, password })
    notifyTaskSubmitted()
  }

  const handleExport = (row: any) => {
    setExportRow(row)
    setExportOpen(true)
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Image'),
      key: 'repo_tags',
      minWidth: 180,
      resizable: true,
      ellipsis: true,
      render: (_, row) => row.repo_tags?.join(', ') || '-',
    },
    {
      title: $gettext('Status'),
      key: 'containers',
      width: 120,
      render: (_, row) => {
        const used = countContainers(row)
        if (used === undefined) return '-'
        if (used === 0) return <Tag>{$gettext('Not Used')}</Tag>
        return (
          <Tag color="green" title={`${$gettext('Container Count')}: ${used}`}>
            {$gettext('In Use')} ({used})
          </Tag>
        )
      },
    },
    {
      title: 'ID',
      key: 'id',
      width: 160,
      render: (_, row) => (
        <Typography.Text copyable={{ text: row.id }} className="font-mono">
          {shortId(row.id)}
        </Typography.Text>
      ),
    },
    {
      title: $gettext('Size'),
      key: 'size',
      dataIndex: 'size',
      width: 110,
      align: 'end',
    },
    {
      title: $gettext('Creation Time'),
      key: 'created_at',
      width: 190,
      render: (_, row) => formatDateTime(row.created_at),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 140,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'export', label: $gettext('Export'), onClick: () => handleExport(row) },
            deleteAction(row.id, imageName(row)),
          ]}
        />
      ),
    },
  ]

  const pullButton = (
    <Button type="primary" disabled={!!error} onClick={() => setPullOpen(true)}>
      {$gettext('Pull Image')}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton {...refreshProps} />}>
        {pullButton}
        <Button disabled={!!error} onClick={() => setImportOpen(true)}>
          {$gettext('Import Image')}
        </Button>
        <PruneButton
          label={$gettext('Cleanup Images')}
          content={$gettext(
            'This will delete all images not used by any container, including tagged ones',
          )}
          disabled={!!error}
          prune={container.imagePrune}
          queryKey={listKey}
        />
        <BulkDeleteButton {...bulkDeleteProps} />
      </TableToolbar>
      <ResourceTable {...tableProps} rowKey="id" columns={columns} emptyAction={pullButton} />
      <ImagePullModal
        open={pullOpen}
        onOpenChange={setPullOpen}
        onSuccess={handlePulled}
        onBackground={handleBackground}
      />
      <AppModal
        size="sm"
        open={exportOpen}
        onOpenChange={setExportOpen}
        title={`${$gettext('Export Image')} - ${exportRow && imageName(exportRow)}`}
      >
        <ExportForm id={exportRow?.id} onClose={() => setExportOpen(false)} />
      </AppModal>
      <AppModal
        size="sm"
        open={importOpen}
        onOpenChange={setImportOpen}
        title={$gettext('Import Image')}
      >
        <ImportForm onClose={() => setImportOpen(false)} />
      </AppModal>
    </>
  )
}

function ExportForm({ id, onClose }: { id: string; onClose: () => void }) {
  const [form] = Form.useForm<{ path: string }>()

  const handleExport = async () => {
    await container.imageExport(id, form.getFieldsValue().path)
    notifyTaskSubmitted()
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ path: '' }}>
      <Form.Item
        name="path"
        label={$gettext('Save Directory')}
        extra={$gettext('Leave empty to use the backup directory')}
      >
        <PathPicker dir />
      </Form.Item>
      <ModalFooter okText={$gettext('Export')} onOk={handleExport} onCancel={onClose} />
    </Form>
  )
}

function ImportForm({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm<{ path: string }>()

  const handleImport = async () => {
    await container.imageImport(form.getFieldsValue().path)
    notifyTaskSubmitted()
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ path: '' }}>
      <Form.Item
        name="path"
        label={$gettext('Image Archive')}
        rules={[{ required: true, message: $gettext('Please select the image archive') }]}
      >
        <PathPicker dir={false} placeholder="/path/to/image.tar" />
      </Form.Item>
      <ModalFooter okText={$gettext('Import')} onOk={handleImport} onCancel={onClose} />
    </Form>
  )
}
