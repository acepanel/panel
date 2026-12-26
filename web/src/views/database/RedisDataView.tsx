import { PlusOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Button, Form, Input, InputNumber, Select, Tag, Typography } from 'antd'
import { useState } from 'react'

import database from '@/api/panel/database'
import AppButton from '@/components/system/AppButton'
import AppModal from '@/components/system/AppModal'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import ModalFooter from '@/components/system/ModalFooter'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { formatShortDuration } from '@/utils/common'
import { message } from '@/utils/feedback'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import ConfirmContent from './ConfirmContent'
import { defaultServer, serverLabel } from './helpers'
import RedisKeyModal from './RedisKeyModal'
import ServerSelect from './ServerSelect'

const listKey = ['database', 'redisData']

const formatTTL = (ttl: number) => {
  if (ttl === -1) return $gettext('Permanent')
  if (ttl === -2) return $gettext('Expired')
  return formatShortDuration(ttl)
}

/** 没有通配符时按包含匹配 */
const toPattern = (keyword: string) =>
  !keyword || /[*?[]/.test(keyword) ? keyword : `*${keyword}*`

/** servers 是全部 Redis 服务器，至少有一台 */
export default function RedisDataView({ servers }: { servers: any[] }) {
  const [selected, setSelected] = useState<number>()
  const server = servers.find(({ id }) => id === selected) ?? defaultServer(servers)
  const serverId: number = server.id
  const [db, setDb] = useState(0)
  const [search, setSearch] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [ttlOpen, setTtlOpen] = useState(false)
  const [renameOpen, setRenameOpen] = useState(false)
  // 上面几个弹窗针对的行
  const [current, setCurrent] = useState<any>()

  const {
    data: dbCount,
    isFetching: dbLoading,
    refetch: refetchCount,
  } = useQuery({
    queryKey: ['database', 'redisDatabaseCount', serverId],
    queryFn: () => database.redisDatabaseCount(serverId),
  })
  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: [...listKey, serverId, db, search],
    queryFn: (page, pageSize) =>
      database.redisData(serverId, db, page, pageSize, toPattern(search)),
  })

  const handleRefresh = () => Promise.all([refetchCount(), refresh()])

  const handleEdit = (row: any) => {
    setCurrent(row)
    setEditOpen(true)
  }

  const handleDelete = async (key: string) => {
    await database.redisKeyDelete(serverId, db, key)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const handleClear = async () => {
    await database.redisClear(serverId, db)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Cleared successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Key'),
      key: 'key',
      dataIndex: 'key',
      minWidth: 200,
      resizable: true,
      ellipsis: true,
      render: (key, row) => (
        <Typography.Link onClick={() => handleEdit(row)}>{key}</Typography.Link>
      ),
    },
    {
      title: $gettext('Type'),
      key: 'type',
      dataIndex: 'type',
      width: 100,
      render: (type) => <Tag>{type}</Tag>,
    },
    {
      title: 'TTL',
      key: 'ttl',
      dataIndex: 'ttl',
      width: 120,
      align: 'end',
      render: formatTTL,
    },
    {
      title: $gettext('Size'),
      key: 'size',
      dataIndex: 'size',
      width: 120,
      align: 'end',
      render: (size) => formatBytes(size),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 220,
      render: (_, row) => (
        <RowActions
          actions={[
            { key: 'edit', label: $gettext('Edit'), onClick: () => handleEdit(row) },
            {
              key: 'ttl',
              label: 'TTL',
              onClick: () => {
                setCurrent(row)
                setTtlOpen(true)
              },
            },
            {
              key: 'rename',
              label: $gettext('Rename'),
              onClick: () => {
                setCurrent(row)
                setRenameOpen(true)
              },
            },
            deleteAction({ name: row.key, onClick: () => handleDelete(row.key) }),
          ]}
        />
      ),
    },
  ]

  const createButton = (
    <Button
      type="primary"
      icon={<PlusOutlined />}
      disabled={!!error}
      onClick={() => setCreateOpen(true)}
    >
      {$gettext('Create Key')}
    </Button>
  )

  return (
    <>
      <TableToolbar
        extra={
          <>
            <ServerSelect
              servers={servers}
              value={serverId}
              onChange={(id) => {
                setSelected(id)
                setDb(0)
              }}
            />
            <Select
              className="md:w-30"
              loading={dbLoading}
              value={db}
              options={Array.from({ length: dbCount || 16 }, (_, index) => ({
                label: `DB${index}`,
                value: index,
              }))}
              onChange={setDb}
            />
            <SearchInput
              className="md:w-75"
              placeholder={$gettext('Search key pattern, e.g. user:*')}
              onSearch={setSearch}
            />
            <RefreshButton loading={loading} onClick={handleRefresh} />
          </>
        }
      >
        {createButton}
        <ConfirmDialog
          type="danger"
          countdown={5}
          content={
            <ConfirmContent
              detail={`${$gettext('Database')}: DB${db}`}
              server={serverLabel(server)}
            >
              {$gettext('Are you sure you want to clear the current database?')}
            </ConfirmContent>
          }
          okText={$gettext('Clear')}
          onConfirm={handleClear}
        >
          <AppButton danger disabled={!!error}>
            {$gettext('Clear DB')}
          </AppButton>
        </ConfirmDialog>
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={handleRefresh} />
      ) : (
        <DataTable
          rowKey="key"
          striped
          loading={loading}
          columns={columns}
          dataSource={items}
          pagination={pagination}
          emptyAction={!search && createButton}
        />
      )}
      <RedisKeyModal open={createOpen} onOpenChange={setCreateOpen} serverId={serverId} db={db} />
      <RedisKeyModal
        open={editOpen}
        onOpenChange={setEditOpen}
        serverId={serverId}
        db={db}
        row={current}
      />
      <AppModal
        size="sm"
        open={ttlOpen}
        onOpenChange={setTtlOpen}
        title={`${$gettext('Set TTL')} - ${current?.key}`}
      >
        <TTLForm serverId={serverId} db={db} row={current} onClose={() => setTtlOpen(false)} />
      </AppModal>
      <AppModal
        size="sm"
        open={renameOpen}
        onOpenChange={setRenameOpen}
        title={`${$gettext('Rename Key')} - ${current?.key}`}
      >
        <RenameForm
          serverId={serverId}
          db={db}
          row={current}
          onClose={() => setRenameOpen(false)}
        />
      </AppModal>
    </>
  )
}

interface KeyFormProps {
  serverId: number
  db: number
  row: any
  onClose: () => void
}

function TTLForm({ serverId, db, row, onClose }: KeyFormProps) {
  const [form] = Form.useForm<{ ttl: number }>()

  const handleSubmit = async () => {
    await database.redisKeyTTL(serverId, db, row.key, form.getFieldsValue().ttl)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Saved successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ ttl: row.ttl > 0 ? row.ttl : -1 }}>
      <Form.Item name="ttl" label="TTL" extra={$gettext('-1 means no expiration')}>
        <InputNumber className="w-full" min={-1} suffix={$gettext('sec')} />
      </Form.Item>
      <ModalFooter onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}

function RenameForm({ serverId, db, row, onClose }: KeyFormProps) {
  const [form] = Form.useForm<{ name: string }>()

  const handleSubmit = async () => {
    await database.redisKeyRename(serverId, db, row.key, form.getFieldsValue().name)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Renamed successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ name: row.key }}>
      <Form.Item name="name" label={$gettext('New Key')} rules={[{ required: true }]}>
        <Input placeholder={$gettext('Enter new key name')} />
      </Form.Item>
      <ModalFooter okText={$gettext('Rename')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
