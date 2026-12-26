import { useQuery } from '@tanstack/react-query'
import { Badge, Typography } from 'antd'
import { useState } from 'react'

import prometheus from '@/api/apps/prometheus'
import CommonEditor from '@/components/common/CommonEditor'
import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import ModalFooter from '@/components/system/ModalFooter'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import { notifyTaskSubmitted } from '@/utils/task'

const listKey = ['prometheus', 'exporters']

export default function PrometheusExportersView() {
  const [configOpen, setConfigOpen] = useState(false)
  const [config, setConfig] = useState({ slug: '', name: '', content: '' })

  const { data, error, isFetching, refetch } = useQuery({
    queryKey: listKey,
    queryFn: () => muteAlert(() => prometheus.exporters()),
  })

  const run = async (action: (slug: string) => Promise<unknown>, slug: string, text: string) => {
    await action(slug)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success(text)
  }

  const submit = async (action: (slug: string) => Promise<unknown>, slug: string) => {
    await action(slug)
    notifyTaskSubmitted()
  }

  const handleOpenConfig = async (slug: string, name: string) => {
    setConfig({ slug, name, content: await prometheus.exporterConfig(slug) })
    setConfigOpen(true)
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      dataIndex: 'name',
      minWidth: 200,
      ellipsis: true,
    },
    {
      title: $gettext('Status'),
      key: 'status',
      width: 150,
      render: (_, row) => {
        if (!row.installed) {
          return <Typography.Text type="secondary">{$gettext('Not Installed')}</Typography.Text>
        }
        return row.running ? (
          <Badge status="success" text={$gettext('Running')} />
        ) : (
          <Badge status="default" text={$gettext('Stopped')} />
        )
      },
    },
    {
      title: $gettext('Description'),
      key: 'description',
      dataIndex: 'description',
      minWidth: 250,
      ellipsis: true,
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 240,
      render: (_, { slug, name, installed, running, has_config }) => (
        <RowActions
          actions={
            installed
              ? [
                  !running && {
                    key: 'start',
                    label: $gettext('Start'),
                    onClick: () =>
                      run(prometheus.startExporter, slug, $gettext('Started successfully')),
                  },
                  running && {
                    key: 'stop',
                    label: $gettext('Stop'),
                    confirm: {
                      content: $gettext('Are you sure you want to stop %{ service }?', {
                        service: name,
                      }),
                      okText: $gettext('Stop'),
                    },
                    onClick: () =>
                      run(prometheus.stopExporter, slug, $gettext('Stopped successfully')),
                  },
                  running && {
                    key: 'restart',
                    label: $gettext('Restart'),
                    onClick: () =>
                      run(prometheus.restartExporter, slug, $gettext('Restarted successfully')),
                  },
                  has_config && {
                    key: 'config',
                    label: $gettext('Config'),
                    onClick: () => handleOpenConfig(slug, name),
                  },
                  {
                    key: 'uninstall',
                    label: $gettext('Uninstall'),
                    danger: true,
                    confirm: {
                      title: $gettext('Confirm Uninstall'),
                      content: $gettext('Are you sure you want to uninstall %{ name }?', { name }),
                      okText: $gettext('Uninstall'),
                      countdown: 5,
                    },
                    onClick: () => submit(prometheus.uninstallExporter, slug),
                  },
                ]
              : [
                  {
                    key: 'install',
                    label: $gettext('Install'),
                    confirm: {
                      title: $gettext('Confirm Install'),
                      content: $gettext('Are you sure you want to install %{ name }?', { name }),
                      okText: $gettext('Install'),
                    },
                    onClick: () => submit(prometheus.installExporter, slug),
                  },
                ]
          }
        />
      ),
    },
  ]

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={isFetching} onClick={refetch} />}>
        <Typography.Text type="secondary">
          {$gettext(
            'Manage Prometheus exporters. Exporters collect metrics from various services.',
          )}
        </Typography.Text>
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <DataTable
          rowKey="slug"
          striped
          loading={isFetching}
          columns={columns}
          dataSource={data ?? []}
        />
      )}
      <AppModal
        open={configOpen}
        onOpenChange={setConfigOpen}
        size="lg"
        title={`${$gettext('Exporter Configuration')} - ${config.name}`}
      >
        <ConfigEditor
          slug={config.slug}
          initial={config.content}
          onClose={() => setConfigOpen(false)}
        />
      </AppModal>
    </>
  )
}

interface ConfigEditorProps {
  slug: string
  initial: string
  onClose: () => void
}

function ConfigEditor({ slug, initial, onClose }: ConfigEditorProps) {
  const [content, setContent] = useState(initial)
  const dirty = content !== initial

  const handleSave = async () => {
    await prometheus.saveExporterConfig(slug, content)
    // 保存配置会重启服务
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Saved successfully'))
    onClose()
  }

  return (
    <>
      <CommonEditor
        value={content}
        onChange={setContent}
        height="50vh"
        onSave={dirty ? handleSave : undefined}
      />
      <ModalFooter
        okText={$gettext('Save and Restart')}
        okButtonProps={{ disabled: !dirty }}
        onOk={handleSave}
        onCancel={onClose}
      />
    </>
  )
}
