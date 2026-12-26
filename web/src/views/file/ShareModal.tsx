import { DownloadOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Flex, Form, InputNumber, Select, Tag, Typography, type InputNumberProps } from 'antd'
import clsx from 'clsx'
import { useState } from 'react'

import file from '@/api/panel/file'
import AppButton from '@/components/system/AppButton'
import AppModal from '@/components/system/AppModal'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import { useResponsive } from '@/hooks/useResponsive'
import { copyText } from '@/utils/clipboard'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  path: string
}

interface FileShare {
  id: number
  token: string
  path: string
  downloads: number
  /** 0 表示不限 */
  max_downloads: number
  expired_at: string
}

const listKey = ['file', 'shareList']

export default function ShareModal({ open, onOpenChange, path }: Props) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      title={$gettext('Share - %{ path }', { path })}
    >
      <Shares path={path} />
    </AppModal>
  )
}

const shareUrl = (token: string) => `${window.location.origin}/download/${token}`

const copyLink = (token: string) => copyText(shareUrl(token))

function Shares({ path }: { path: string }) {
  const [createdId, setCreatedId] = useState<number>()

  // 新链接直接出现在列表首行，不等重新获取
  const handleCreated = (share: FileShare) => {
    setCreatedId(share.id)
    queryClient.setQueryData<FileShare[]>(listKey, (prev) => [share, ...(prev ?? [])])
    void queryClient.invalidateQueries({ queryKey: listKey })
    return copyLink(share.token)
  }

  return (
    <>
      <ShareForm path={path} onCreated={handleCreated} />
      <ShareTable path={path} createdId={createdId} />
    </>
  )
}

interface ShareFormProps {
  path: string
  onCreated: (share: FileShare) => Promise<unknown>
}

function ShareForm({ path, onCreated }: ShareFormProps) {
  const [form] = Form.useForm<{ expireHours: number; maxDownloads: number }>()

  const handleCreate = async () => {
    const { maxDownloads, expireHours } = form.getFieldsValue()
    await onCreated(await file.shareCreate(path, maxDownloads, expireHours))
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ expireHours: 24, maxDownloads: 0 }}>
      <div className="grid gap-x-6 md:grid-cols-[1fr_1fr_auto]">
        <Form.Item name="expireHours" label={$gettext('Validity Period')}>
          <Select
            options={[
              { label: $gettext('1 hour'), value: 1 },
              { label: $gettext('1 day'), value: 24 },
              { label: $gettext('7 days'), value: 168 },
              { label: $gettext('30 days'), value: 720 },
            ]}
          />
        </Form.Item>
        <Form.Item name="maxDownloads" label={$gettext('Download Limit')}>
          <LimitInput />
        </Form.Item>
        <AppButton type="primary" className="mb-6 self-end" onClick={handleCreate}>
          {$gettext('Create Share Link')}
        </AppButton>
      </div>
    </Form>
  )
}

function LimitInput(props: InputNumberProps<number>) {
  return (
    <InputNumber
      {...props}
      min={0}
      className="w-full"
      suffix={
        <span className="text-text-tertiary">{props.value === 0 && $gettext('Unlimited')}</span>
      }
    />
  )
}

const isExpired = ({ expired_at }: FileShare) => new Date(expired_at).getTime() <= Date.now()

/** 已过期或下载次数用尽 */
const isInvalid = (share: FileShare) =>
  isExpired(share) || (share.max_downloads > 0 && share.downloads >= share.max_downloads)

const downloadsOf = ({ downloads, max_downloads }: FileShare) =>
  max_downloads > 0 ? `${downloads} / ${max_downloads}` : downloads

function ShareLink({ share }: { share: FileShare }) {
  const url = shareUrl(share.token)
  return (
    <Typography.Text
      type={isInvalid(share) ? 'secondary' : undefined}
      className="block"
      ellipsis={{ tooltip: url }}
    >
      {url}
    </Typography.Text>
  )
}

function ShareExpiry({ share }: { share: FileShare }) {
  const { isMobile } = useResponsive()
  if (isExpired(share)) return <Tag>{$gettext('Expired')}</Tag>
  return formatDateTime(share.expired_at, isMobile ? 'MM-DD HH:mm' : 'YYYY-MM-DD HH:mm')
}

function ShareActions({ share }: { share: FileShare }) {
  const handleDelete = async () => {
    await file.shareDelete(share.id)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Share cancelled successfully'))
  }

  return (
    <Flex wrap className="gap-x-4">
      {!isInvalid(share) && (
        <AppButton type="link" size="small" className="px-0" onClick={() => copyLink(share.token)}>
          {$gettext('Copy Link')}
        </AppButton>
      )}
      <ConfirmDialog
        type="danger"
        title={$gettext('Cancel Share')}
        content={$gettext('Are you sure you want to cancel this share?')}
        onConfirm={handleDelete}
      >
        <AppButton danger type="link" size="small" className="px-0">
          {$gettext('Cancel Share')}
        </AppButton>
      </ConfirmDialog>
    </Flex>
  )
}

function ShareTable({ path, createdId }: { path: string; createdId?: number }) {
  const { isMobile } = useResponsive()
  const { data, error, refetch } = useQuery<FileShare[]>({
    queryKey: listKey,
    queryFn: () => muteAlert(() => file.shareList()),
  })
  if (!data && error) return <LoadError error={error} onRetry={refetch} />
  const shares = (data ?? []).filter((item) => item.path === path)
  if (shares.length === 0) return null

  const columns: DataTableColumn<FileShare>[] = isMobile
    ? [
        {
          key: 'token',
          minWidth: 200,
          render: (_, share) => (
            <>
              <ShareLink share={share} />
              <Flex wrap align="center" justify="space-between" className="gap-x-4">
                <span className="text-xs text-text-secondary tabular-nums">
                  <ShareExpiry share={share} />
                  <DownloadOutlined className="ms-3 me-1" title={$gettext('Downloads')} />
                  {downloadsOf(share)}
                </span>
                <ShareActions share={share} />
              </Flex>
            </>
          ),
        },
      ]
    : [
        {
          title: $gettext('Link'),
          key: 'token',
          minWidth: 220,
          render: (_, share) => <ShareLink share={share} />,
        },
        {
          title: $gettext('Downloads'),
          key: 'downloads',
          width: 110,
          align: 'end',
          render: (_, share) => downloadsOf(share),
        },
        {
          title: $gettext('Expire Time'),
          key: 'expired_at',
          width: 160,
          render: (_, share) => <ShareExpiry share={share} />,
        },
        {
          title: $gettext('Actions'),
          key: 'actions',
          width: 190,
          render: (_, share) => <ShareActions share={share} />,
        },
      ]

  return (
    <DataTable
      rowKey="id"
      size="small"
      tableLayout="fixed"
      showHeader={!isMobile}
      columns={columns}
      dataSource={shares}
      rowClassName={(share) =>
        clsx(
          share.id === createdId && '*:bg-brand-subtle',
          isInvalid(share) && 'text-text-secondary',
        )
      }
    />
  )
}
