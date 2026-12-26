import { useQuery } from '@tanstack/react-query'
import { Form, Select, Tag, Typography } from 'antd'
import { useState } from 'react'

import postgresql from '@/api/apps/postgresql'
import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import RowActions from '@/components/system/RowActions'
import StackedCell from '@/components/system/StackedCell'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { toOptions } from '@/utils/options'
import { notifyTaskSubmitted } from '@/utils/task'

export default function PostgresqlExtensionsView() {
  const [enableOpen, setEnableOpen] = useState(false)
  const [enableRow, setEnableRow] = useState<any>()
  const { data, error, isFetching, refetch } = useQuery<any[]>({
    queryKey: ['postgresql', 'extensions'],
    queryFn: () => muteAlert(() => postgresql.extensions()),
  })
  const extensions = [...(data ?? [])].sort((a, b) => Number(b.installed) - Number(a.installed))

  const handleOpenEnable = (row: any) => {
    setEnableRow(row)
    setEnableOpen(true)
  }

  const handleInstall = async (slug: string) => {
    await postgresql.installExtension(slug)
    notifyTaskSubmitted()
  }

  const handleUninstall = async (slug: string) => {
    await postgresql.uninstallExtension(slug)
    notifyTaskSubmitted()
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: 160,
      render: (_, { name, description }) => <StackedCell note={description}>{name}</StackedCell>,
    },
    {
      title: $gettext('Status'),
      key: 'status',
      width: 170,
      render: (_, row) => {
        if (!row.installed) return <Tag>{$gettext('Not Installed')}</Tag>
        return (
          <Tag color="green">
            {row.installed_version
              ? `${$gettext('Installed')} (${row.installed_version})`
              : $gettext('Installed')}
          </Tag>
        )
      },
    },
    {
      title: $gettext('Extension Name'),
      key: 'ext_name',
      dataIndex: 'ext_name',
      width: 180,
      ellipsis: true,
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 260,
      render: (_, row) => (
        <RowActions
          actions={
            row.installed
              ? [
                  {
                    key: 'enable',
                    label: $gettext('Enable'),
                    onClick: () => handleOpenEnable(row),
                  },
                  {
                    key: 'reinstall',
                    label: $gettext('Reinstall'),
                    confirm: {
                      title: $gettext('Confirm Reinstall'),
                      content: $gettext(
                        'Reinstalling will recompile %{ name } to the latest version provided by the panel. Are you sure?',
                        { name: row.name },
                      ),
                      okText: $gettext('Reinstall'),
                    },
                    onClick: () => handleInstall(row.slug),
                  },
                  {
                    key: 'uninstall',
                    label: $gettext('Uninstall'),
                    danger: true,
                    confirm: {
                      title: $gettext('Confirm Uninstall'),
                      content: $gettext(
                        'Please make sure the extension %{ ext_name } has been dropped (DROP EXTENSION) in all databases that use it, otherwise those databases will fail to load it. Are you sure you want to uninstall %{ name }?',
                        { name: row.name, ext_name: row.ext_name },
                      ),
                      okText: $gettext('Uninstall'),
                      countdown: 5,
                    },
                    onClick: () => handleUninstall(row.slug),
                  },
                ]
              : [
                  {
                    key: 'install',
                    label: $gettext('Install'),
                    confirm: {
                      title: $gettext('Confirm Install'),
                      content: $gettext('Are you sure you want to install %{ name }?', {
                        name: row.name,
                      }),
                      okText: $gettext('Install'),
                    },
                    onClick: () => handleInstall(row.slug),
                  },
                ]
          }
        />
      ),
    },
  ]

  return (
    <>
      <Typography.Paragraph type="secondary">
        {$gettext(
          'Extensions need to be enabled in the database with CREATE EXTENSION, and some may require restarting PostgreSQL.',
        )}
      </Typography.Paragraph>
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <DataTable
          rowKey="slug"
          striped
          loading={isFetching}
          columns={columns}
          dataSource={extensions}
        />
      )}
      <AppModal
        open={enableOpen}
        onOpenChange={setEnableOpen}
        size="sm"
        title={`${$gettext('Enable Extension')} - ${enableRow?.slug}`}
      >
        <EnableForm
          slug={enableRow?.slug}
          extName={enableRow?.ext_name}
          onClose={() => setEnableOpen(false)}
        />
      </AppModal>
    </>
  )
}

interface EnableFormProps {
  slug: string
  extName: string
  onClose: () => void
}

function EnableForm({ slug, extName, onClose }: EnableFormProps) {
  const [form] = Form.useForm<{ database: string }>()
  const { data, error, refetch } = useQuery({
    queryKey: ['postgresql', 'databases'],
    queryFn: () => muteAlert(() => postgresql.databases()),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />

  const handleEnable = async () => {
    await postgresql.enableExtension(slug, form.getFieldsValue(true).database)
    message.success($gettext('Enabled successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical">
      <Form.Item
        name="database"
        label={$gettext('Database')}
        rules={[{ required: true }]}
        extra={$gettext(
          'CREATE EXTENSION %{ ext_name } will be executed in the selected database. Enabling in template1 makes new databases inherit it.',
          { ext_name: extName },
        )}
      >
        <Select showSearch options={toOptions(data)} placeholder={$gettext('Select database')} />
      </Form.Item>
      <ModalFooter okText={$gettext('Enable')} onOk={handleEnable} onCancel={onClose} />
    </Form>
  )
}
