import { CopyOutlined, LoadingOutlined, PlusOutlined } from '@ant-design/icons'
import { useMutation } from '@tanstack/react-query'
import { Button, Checkbox, Flex, Form, Popover, Segmented, Tag, Typography } from 'antd'
import clsx from 'clsx'
import dayjs from 'dayjs'
import { useState } from 'react'

import website from '@/api/panel/website'
import DateTimePicker from '@/components/common/DateTimePicker'
import AppSwitch from '@/components/system/AppSwitch'
import BulkDeleteButton from '@/components/system/BulkDeleteButton'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import InlineInput from '@/components/system/InlineInput'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import SearchInput from '@/components/system/SearchInput'
import TableToolbar from '@/components/system/TableToolbar'
import { useBulkDelete } from '@/hooks/useBulkDelete'
import { usePagedTable } from '@/hooks/usePagedTable'
import { useResponsive } from '@/hooks/useResponsive'
import { certStatus } from '@/utils/cert'
import { copyText } from '@/utils/clipboard'
import { wrapIPv6 } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { openInFiles } from '@/utils/navigation'
import { queryClient } from '@/utils/query'

import BulkCreateModal from './BulkCreateModal'
import CreateModal from './CreateModal'
import EditModal from './EditModal'
import { databaseNames, websiteTypes } from './websiteTypes'

const listKey = ['website', 'list']

const certColors = { success: 'green', warning: 'orange', error: 'red' }

interface Props {
  type: string
  onTypeChange: (type: string) => void
}

export default function ListView({ type, onTypeChange }: Props) {
  const { isMobile } = useResponsive()
  const [keyword, setKeyword] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [bulkCreateOpen, setBulkCreateOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [editing, setEditing] = useState<{ id: number; name: string; tab?: string }>({
    id: 0,
    name: '',
  })

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: [...listKey, type, keyword],
    queryFn: (page, pageSize) => muteAlert(() => website.list(type, page, pageSize, keyword)),
  })
  const { count, unselect, rowSelection, bulkDelete } = useBulkDelete<number>({
    remove: (id) => website.delete(id, true, false),
    queryKey: listKey,
  })

  const handleEdit = ({ id, name }: any, tab?: string) => {
    setEditing({ id, name, tab })
    setEditOpen(true)
  }

  const handleStatus = async (id: number, status: boolean) => {
    await website.status(id, status)
    await queryClient.invalidateQueries({ queryKey: listKey })
    message.success(status ? $gettext('Started successfully') : $gettext('Stopped successfully'))
  }

  const handleExpireAt = async (id: number, expireAt: string | null) => {
    await website.updateExpireAt(id, expireAt)
    await queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Saved successfully'))
  }

  const handleRemark = async (id: number, remark: string) => {
    await website.updateRemark(id, remark)
    await queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Saved successfully'))
  }

  const typeText = ({ type, php }: any) =>
    type === 'php' && php > 0
      ? $gettext('PHP %{ version }', { version: (php / 10).toFixed(1) })
      : (websiteTypes().find(({ value }) => value === type)?.label ?? type)

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Website Name'),
      key: 'name',
      minWidth: 200,
      resizable: true,
      render: (_, row) => (
        <Flex vertical align="start">
          <Typography.Link ellipsis title={row.name} onClick={() => handleEdit(row)}>
            {row.name}
          </Typography.Link>
          {row.domains?.length > 0 && <DomainLinks domains={row.domains} ssl={row.ssl} />}
        </Flex>
      ),
    },
    {
      title: $gettext('Running'),
      key: 'status',
      width: 90,
      render: (_, row) => (
        <AppSwitch
          size="small"
          value={row.status}
          onChange={(status) => handleStatus(row.id, status)}
        />
      ),
    },
    {
      title: 'HTTPS',
      key: 'ssl',
      width: 158,
      render: (_, row) => (
        <a title={$gettext('Click to edit')} onClick={() => handleEdit(row, 'https')}>
          <HttpsStatus ssl={row.ssl} certExpire={row.cert_expire} />
        </a>
      ),
    },
    {
      title: $gettext('Type'),
      key: 'type',
      minWidth: 207,
      resizable: true,
      render: (_, row) => (
        <Flex vertical align="start">
          <Tag>{typeText(row)}</Tag>
          {/* 从开头截断，露出能区分网站的末段 */}
          <Typography.Link
            type="secondary"
            dir="rtl"
            title={row.path}
            className="max-w-full truncate text-xs"
            onClick={() => openInFiles(row.path)}
          >
            <bdi dir="ltr">{row.path}</bdi>
          </Typography.Link>
        </Flex>
      ),
    },
    {
      title: $gettext('Expiration'),
      key: 'expire_at',
      width: 200,
      render: (_, row) => (
        <ExpireAtPicker
          value={row.expire_at}
          onSave={(expireAt) => handleExpireAt(row.id, expireAt)}
        />
      ),
    },
    {
      title: $gettext('Remark'),
      key: 'remark',
      minWidth: 150,
      resizable: true,
      render: (_, row) => (
        <InlineInput value={row.remark} onSave={(remark) => handleRemark(row.id, remark)} />
      ),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 122,
      render: (_, row) => (
        <Actions row={row} onEdit={() => handleEdit(row)} onDeleted={() => unselect(row.id)} />
      ),
    },
  ]

  return (
    <>
      <TableToolbar
        extra={
          <>
            <Segmented
              block={isMobile}
              classNames={{ item: 'flex-auto' }}
              options={[{ label: $gettext('All'), value: 'all' }, ...websiteTypes()]}
              value={type}
              onChange={onTypeChange}
            />
            <SearchInput placeholder={$gettext('Search by name or remark')} onSearch={setKeyword} />
            <RefreshButton loading={loading} onClick={refresh} />
          </>
        }
      >
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
          {$gettext('Create Website')}
        </Button>
        <Button onClick={() => setBulkCreateOpen(true)}>{$gettext('Bulk Create Website')}</Button>
        <BulkDeleteButton
          count={count}
          countdown={5}
          content={$gettext(
            'This will delete the website directory but not the database with the same name. Are you sure you want to delete the selected websites?',
          )}
          onConfirm={bulkDelete}
        />
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable
          rowKey="id"
          striped
          loading={loading}
          columns={columns}
          dataSource={items}
          rowSelection={rowSelection}
          pagination={pagination}
          emptyAction={
            type === 'all' &&
            !keyword && (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
                {$gettext('Create Website')}
              </Button>
            )
          }
        />
      )}
      <CreateModal open={createOpen} onOpenChange={setCreateOpen} type={type} />
      <BulkCreateModal open={bulkCreateOpen} onOpenChange={setBulkCreateOpen} type={type} />
      <EditModal
        open={editOpen}
        onOpenChange={setEditOpen}
        site={editing}
        initialTab={editing.tab}
      />
    </>
  )
}

/** 首个域名可直接打开，悬停列出全部域名 */
function DomainLinks({ domains, ssl }: { domains: string[]; ssl: boolean }) {
  const urls = domains.map((domain) => `${ssl ? 'https' : 'http'}://${wrapIPv6(domain)}`)

  return (
    <Popover
      placement="bottomLeft"
      mouseEnterDelay={0.3}
      content={
        <Flex vertical gap="small">
          {urls.map((url) => (
            <Flex key={url} align="center" gap="small">
              <a href={url} target="_blank" rel="noreferrer">
                {url}
              </a>
              <Button
                type="text"
                size="small"
                icon={<CopyOutlined />}
                title={$gettext('Copy')}
                onClick={() => copyText(url)}
              />
            </Flex>
          ))}
        </Flex>
      }
    >
      <Flex gap="small" className="max-w-full">
        <Typography.Link
          ellipsis
          type="secondary"
          className="text-xs"
          href={urls[0]}
          target="_blank"
          rel="noreferrer"
        >
          {domains[0]}
        </Typography.Link>
        {domains.length > 1 && (
          <Typography.Text type="secondary" className="shrink-0 text-xs">
            +{domains.length - 1}
          </Typography.Text>
        )}
      </Flex>
    </Popover>
  )
}

interface HttpsStatusProps {
  ssl: boolean
  /** 证书剩余天数，没有证书时为空 */
  certExpire: string
}

function HttpsStatus({ ssl, certExpire }: HttpsStatusProps) {
  const days = Number(certExpire)
  const cert = days
    ? certStatus(
        dayjs()
          .add(days * 24, 'hour')
          .toISOString(),
      )
    : undefined
  if (ssl) {
    return (
      <Tag
        color={cert && certColors[cert.tone]}
        className="max-w-full cursor-pointer truncate align-middle hover:opacity-60"
      >
        {cert?.text ?? $gettext('Not configured')}
      </Tag>
    )
  }
  return (
    <Typography.Text type="secondary" className="hover:opacity-60">
      {cert ? $gettext('Disabled') : $gettext('Not configured')}
      {cert && <div className="text-xs">{cert.text}</div>}
    </Typography.Text>
  )
}

interface ExpireAtPickerProps {
  value: string | null
  onSave: (value: string | null) => Promise<unknown>
}

function ExpireAtPicker({ value, onSave }: ExpireAtPickerProps) {
  const { mutate, isPending, variables } = useMutation({
    mutationFn: (next: string | null) => onSave(next),
  })
  const current = isPending ? variables : value

  return (
    <DateTimePicker
      size="small"
      variant="borderless"
      className={clsx('tabular-nums', dayjs(current).isBefore() && '[&_input]:text-error')}
      placeholder={$gettext('Permanent')}
      disabled={isPending}
      suffix={isPending ? <LoadingOutlined /> : undefined}
      value={current ? dayjs(current).valueOf() : null}
      onChange={(time) => mutate(time ? new Date(time).toISOString() : null)}
    />
  )
}

interface ActionsProps {
  row: any
  onEdit: () => void
  onDeleted: () => void
}

/** 每行各有一份删除选项，不会带到别的行 */
function Actions({ row, onEdit, onDeleted }: ActionsProps) {
  const [form] = Form.useForm<{ path: boolean; db: boolean }>()

  const handleDelete = async () => {
    const { path, db } = form.getFieldsValue()
    await website.delete(row.id, path, db)
    onDeleted()
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  return (
    <RowActions
      actions={[
        { key: 'edit', label: $gettext('Edit'), onClick: onEdit },
        deleteAction({
          content: (
            <Form form={form} preserve={false} initialValues={{ path: true, db: false }}>
              <Flex vertical gap="small">
                <strong>
                  {$gettext('Are you sure you want to delete website %{ name }?', {
                    name: row.name,
                  })}
                </strong>
                <Form.Item name="path" valuePropName="checked" noStyle>
                  <Checkbox>{$gettext('Delete website directory')}</Checkbox>
                </Form.Item>
                <Form.Item name="db" valuePropName="checked" noStyle>
                  <Checkbox>
                    {$gettext('Delete local database and user with the same name')}
                  </Checkbox>
                </Form.Item>
                <Typography.Text type="secondary" className="ps-6 break-all whitespace-pre-line">
                  {databaseNames(row.name).join('\n')}
                </Typography.Text>
              </Flex>
            </Form>
          ),
          countdown: 5,
          onClick: handleDelete,
        }),
      ]}
    />
  )
}
