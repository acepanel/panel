import { PlusOutlined } from '@ant-design/icons'
import { useQuery, type QueryKey } from '@tanstack/react-query'
import { Button, Form, Input } from 'antd'
import { useState, type ReactNode } from 'react'

import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

interface StreamListProps {
  queryKey: QueryKey
  fetch: () => Promise<any[]>
  remove: (name: string) => Promise<unknown>
  /** 名称与操作之间的列 */
  columns: DataTableColumn<any>[]
  addText: string
  emptyText: string
  createTitle: string
  editTitle: string
  /** row 为编辑中的行，新建时为空 */
  renderForm: (row: any, onClose: () => void) => ReactNode
}

/** 四层代理的服务器或上游列表，新建与编辑共用一个弹窗 */
export default function StreamList({
  queryKey,
  fetch,
  remove,
  columns,
  addText,
  emptyText,
  createTitle,
  editTitle,
  renderForm,
}: StreamListProps) {
  const [open, setOpen] = useState(false)
  const [row, setRow] = useState<any>()
  const { data, error, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () => muteAlert(() => fetch()),
  })

  const handleOpen = (row?: any) => {
    setRow(row)
    setOpen(true)
  }

  const handleDelete = async (name: string) => {
    await remove(name)
    void queryClient.invalidateQueries({ queryKey })
    message.success($gettext('Deleted successfully'))
  }

  const addButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => handleOpen()}>
      {addText}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={isFetching} onClick={() => refetch()} />}>
        {addButton}
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <DataTable<any>
          rowKey="name"
          striped
          loading={isFetching}
          columns={[
            {
              title: $gettext('Name'),
              key: 'name',
              dataIndex: 'name',
              minWidth: 150,
              resizable: true,
              ellipsis: true,
              render: (name, row) => <a onClick={() => handleOpen(row)}>{name}</a>,
            },
            ...columns,
            {
              title: $gettext('Actions'),
              key: 'actions',
              width: 160,
              render: (_, row) => (
                <RowActions
                  actions={[
                    { key: 'edit', label: $gettext('Edit'), onClick: () => handleOpen(row) },
                    deleteAction({ name: row.name, onClick: () => handleDelete(row.name) }),
                  ]}
                />
              ),
            },
          ]}
          dataSource={data ?? []}
          emptyText={emptyText}
          emptyAction={addButton}
        />
      )}
      <AppModal
        open={open}
        onOpenChange={setOpen}
        title={row ? `${editTitle} - ${row.name}` : createTitle}
      >
        {renderForm(row, () => setOpen(false))}
      </AppModal>
    </>
  )
}

export function StreamNameField() {
  return (
    <Form.Item
      name="name"
      label={$gettext('Name')}
      extra={$gettext('Only letters, numbers, underscores and hyphens')}
      rules={[{ required: true }]}
    >
      <Input />
    </Form.Item>
  )
}
