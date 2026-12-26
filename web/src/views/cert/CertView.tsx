import { PlusOutlined } from '@ant-design/icons'
import { Button, Flex, Tag, Typography } from 'antd'
import { use, useState } from 'react'

import cert from '@/api/panel/cert'
import AppSwitch from '@/components/system/AppSwitch'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import StackedCell from '@/components/system/StackedCell'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { useResponsive } from '@/hooks/useResponsive'
import { certStatus } from '@/utils/cert'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import { CertContext } from './certContext'
import CertModal from './CertModal'
import { certListKey, updateCert } from './certs'
import DeployModal from './DeployModal'
import ObtainModal, { type ObtainMode } from './ObtainModal'
import OverflowTags, { RestTag } from './OverflowTags'
import UploadCertModal from './UploadCertModal'
import ViewModal from './ViewModal'

type DialogName = 'create' | 'upload' | 'edit' | 'obtain' | 'deploy' | 'view'

interface Dialog {
  name?: DialogName
  open: boolean
  row?: any
  mode?: ObtainMode
}

// 尚未签发时后端返回零值时间
const hasTime = (time: string) => !time.startsWith('0001-')

export default function CertView() {
  const { websites } = use(CertContext)
  const { isMobile } = useResponsive()
  const [dialog, setDialog] = useState<Dialog>({ open: false })
  const { name, row: current, mode } = dialog

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: certListKey,
    queryFn: (page, pageSize) => muteAlert(() => cert.certs(page, pageSize)),
  })

  const openDialog = (name: DialogName, row?: any, mode?: ObtainMode) =>
    setDialog({ name, row, mode, open: true })

  const dialogProps = (own: DialogName) => ({
    open: dialog.open && name === own,
    onOpenChange: () => setDialog((prev) => ({ ...prev, open: false })),
  })

  const handleAutoRenewal = async (row: any, auto_renewal: boolean) => {
    await updateCert(row, { auto_renewal })
    await queryClient.invalidateQueries({ queryKey: certListKey })
    message.success($gettext('Saved successfully'))
  }

  const handleDelete = async (id: number) => {
    await cert.certDelete(id)
    void queryClient.invalidateQueries({ queryKey: certListKey })
    message.success($gettext('Deleted successfully'))
  }

  const actionsOf = (row: any) => {
    const hasCert = row.cert !== '' && row.key !== ''
    // 从路径导入的证书以重新读取文件代替续签
    const uploaded = row.type === 'upload'
    return [
      !uploaded &&
        !hasCert && {
          key: 'issue',
          label: $gettext('Issue'),
          onClick: () => openDialog('obtain', row, 'obtain'),
        },
      (uploaded ? row.cert_path : row.cert_url) !== '' && {
        key: 'renew',
        label: uploaded ? $gettext('Refresh') : $gettext('Renewal'),
        onClick: () => openDialog('obtain', row, uploaded ? 'refresh' : 'renew'),
      },
      hasCert && {
        key: 'view',
        label: $gettext('View'),
        onClick: () => openDialog('view', row),
      },
      hasCert && {
        key: 'deploy',
        label: $gettext('Deploy'),
        onClick: () => openDialog('deploy', row),
      },
      { key: 'edit', label: $gettext('Edit'), onClick: () => openDialog('edit', row) },
      deleteAction({
        name: row.domains?.[0] ?? $gettext('Certificate'),
        onClick: () => handleDelete(row.id),
      }),
    ]
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Domain'),
      key: 'domains',
      minWidth: isMobile ? 170 : 200,
      resizable: true,
      render: (_, row) => <DomainCell row={row} onClick={() => openDialog('edit', row)} />,
    },
    {
      title: $gettext('Expiration Time'),
      key: 'not_after',
      width: 165,
      render: (_, row) => <ExpiryCell notAfter={row.not_after} />,
    },
    {
      title: $gettext('Issuer'),
      key: 'issuer',
      minWidth: 130,
      resizable: true,
      ellipsis: true,
      render: (_, row) => row.issuer || '-',
    },
    {
      title: $gettext('Associated Website'),
      key: 'website_ids',
      minWidth: 170,
      resizable: true,
      render: (_, row) => (
        <OverflowTags
          items={(row.website_ids ?? []).map(
            (id: number) => websites.find((item) => item.value === id)?.label ?? String(id),
          )}
        />
      ),
    },
    {
      title: $gettext('Auto Renewal'),
      key: 'auto_renewal',
      width: 125,
      // 粘贴内容上传的证书没有来源，不能自动更新
      render: (_, row) =>
        row.type === 'upload' && !row.cert_path ? (
          '-'
        ) : (
          <>
            <AppSwitch
              size="small"
              value={row.auto_renewal}
              onChange={(checked) => handleAutoRenewal(row, checked)}
            />
            {row.auto_renewal && hasTime(row.next_renewal) && (
              <DateLine time={row.next_renewal} label={$gettext('Next Renewal Time')} />
            )}
          </>
        ),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 210,
      render: (_, row) => <RowActions actions={actionsOf(row)} />,
    },
  ]

  const createButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => openDialog('create')}>
      {$gettext('Create Certificate')}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        {createButton}
        <Button onClick={() => openDialog('upload')}>{$gettext('Upload Certificate')}</Button>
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
          pagination={pagination}
          emptyAction={createButton}
        />
      )}
      <CertModal
        {...dialogProps('create')}
        onCreated={(row) => openDialog('obtain', row, 'obtain')}
      />
      <CertModal {...dialogProps('edit')} editItem={current} />
      <UploadCertModal {...dialogProps('upload')} onUploaded={(row) => openDialog('deploy', row)} />
      <ObtainModal
        {...dialogProps('obtain')}
        row={current}
        mode={mode}
        onDeploy={() => openDialog('deploy', current)}
      />
      <DeployModal {...dialogProps('deploy')} row={current} />
      <ViewModal {...dialogProps('view')} row={current} />
    </>
  )
}

const typeLabels: Record<string, string> = {
  P384: 'P-384',
  '3072': 'RSA-3072',
  '4096': 'RSA-4096',
}

function DomainCell({ row, onClick }: { row: any; onClick: () => void }) {
  const { accounts } = use(CertContext)
  const domains: string[] = row.domains ?? []
  const [first = $gettext('None')] = domains
  // 上传的证书没有账户，显示它跟随的文件
  const source =
    row.type === 'upload'
      ? row.cert_path
      : accounts.find((item) => item.value === row.account_id)?.label

  return (
    <StackedCell
      note={[typeLabels[row.type] ?? $gettext('Upload'), source].filter(Boolean).join(' · ')}
    >
      <Flex align="center" gap="small">
        <Typography.Text ellipsis={{ tooltip: first }}>
          <a onClick={onClick}>{first}</a>
        </Typography.Text>
        <RestTag items={domains} shown={1} />
      </Flex>
    </StackedCell>
  )
}

function ExpiryCell({ notAfter }: { notAfter: string }) {
  if (!hasTime(notAfter)) return <Tag>{$gettext('Not issued')}</Tag>
  const { tone, text } = certStatus(notAfter)

  return (
    <>
      <Tag color={tone} className="whitespace-nowrap">
        {text}
      </Tag>
      <DateLine time={notAfter} />
    </>
  )
}

/** 单元格第二行的日期，悬停显示完整时间 */
function DateLine({ time, label }: { time: string; label?: string }) {
  return (
    <Typography.Text
      type="secondary"
      className="block text-xs tabular-nums"
      title={[label, formatDateTime(time)].filter(Boolean).join(' ')}
    >
      {formatDateTime(time, 'YYYY-MM-DD')}
    </Typography.Text>
  )
}
