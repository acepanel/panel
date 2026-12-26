import { PlusOutlined } from '@ant-design/icons'
import { Button } from 'antd'
import { useState, type ComponentType } from 'react'

import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import type { CredentialModalProps } from './certs'
import { useCertUsage } from './hooks/useCertUsage'
import OverflowTags from './OverflowTags'

interface CredentialTableProps {
  queryKey: string[]
  fetch: (page: number, pageSize: number) => Promise<any>
  remove: (id: number) => Promise<unknown>
  /** 证书里指向本表的字段 */
  linkField: 'account_id' | 'dns_id'
  nameField: 'email' | 'name'
  nameTitle: string
  /** 名称与证书之间的列 */
  columns: DataTableColumn<any>[]
  createText: string
  modal: ComponentType<CredentialModalProps>
}

/** 签发证书所用的账户、DNS 列表 */
export default function CredentialTable({
  queryKey,
  fetch,
  remove,
  linkField,
  nameField,
  nameTitle,
  columns: ownColumns,
  createText,
  modal: EditModal,
}: CredentialTableProps) {
  const [modalOpen, setModalOpen] = useState(false)
  const [editItem, setEditItem] = useState<any>()
  const { usedBy, ...usage } = useCertUsage(linkField)
  const { items, loading, pagination, refresh, ...list } = usePagedTable({
    queryKey,
    queryFn: (page, pageSize) => muteAlert(() => fetch(page, pageSize)),
  })
  // 不知道有没有证书在用时不能删除
  const error = list.error ?? usage.error

  const openModal = (row?: any) => {
    setEditItem(row)
    setModalOpen(true)
  }

  const handleDelete = async (id: number) => {
    await remove(id)
    void queryClient.invalidateQueries({ queryKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: nameTitle,
      key: 'name',
      minWidth: 200,
      resizable: true,
      ellipsis: true,
      render: (_, row) => <a onClick={() => openModal(row)}>{row[nameField]}</a>,
    },
    ...ownColumns,
    {
      title: $gettext('Certificate'),
      key: 'certs',
      minWidth: 260,
      resizable: true,
      render: (_, row) => <OverflowTags items={usedBy(row.id)} />,
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 130,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => openModal(row) },
            deleteAction({
              content: <DeleteWarning name={row[nameField]} domains={usedBy(row.id)} />,
              onClick: () => handleDelete(row.id),
            }),
          ]}
        />
      ),
    },
  ]

  const createButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => openModal()}>
      {createText}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        {createButton}
      </TableToolbar>
      {error ? (
        <LoadError
          error={error}
          onRetry={() => Promise.all([list.error && refresh(), usage.error && usage.refetch()])}
        />
      ) : (
        <DataTable
          rowKey="id"
          striped
          loading={loading}
          columns={columns}
          dataSource={items}
          pagination={pagination}
          emptyAction={createButton}
        />
      )}
      <EditModal open={modalOpen} onOpenChange={setModalOpen} editItem={editItem} />
    </>
  )
}

/** 写明正在使用它的证书 */
function DeleteWarning({ name, domains }: { name: string; domains: string[] }) {
  return (
    <>
      {$gettext('Are you sure you want to delete %{ name }?', { name })}
      {domains.length > 0 && (
        <div className="mt-2">
          {$gettext(
            'It is used by certificates %{ domains }, which may fail to renew after deletion.',
            { domains: domains.join(', ') },
          )}
        </div>
      )}
    </>
  )
}
