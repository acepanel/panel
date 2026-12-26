import { Badge, Flex, Tag, Typography, type BadgeProps } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import app from '@/api/panel/app'
import LocalIcon from '@/components/custom/LocalIcon'
import AppSwitch from '@/components/system/AppSwitch'
import DataTable, { type DataTableColumn, type DataTableProps } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import RowActions from '@/components/system/RowActions'
import StackedCell from '@/components/system/StackedCell'
import { useResponsive } from '@/hooks/useResponsive'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'
import { notifyTaskSubmitted } from '@/utils/task'

import type { Item } from './items'
import VersionModal from './VersionModal'

interface ItemTableProps extends Omit<DataTableProps<Item>, 'columns' | 'rowKey' | 'striped'> {
  /** 读取失败时代替表格显示 */
  error: Error | null
  onRetry: () => unknown
  /** 运行状态列 */
  status?: boolean
  /** 首页显示开关列，只有应用支持 */
  show?: boolean
}

const updateShow = async (slug: string, show: boolean) => {
  await app.updateShow(slug, show)
  await queryClient.invalidateQueries({ queryKey: ['app', 'list'] })
  message.success($gettext('Setup successfully'))
}

const submit = async (send: () => Promise<unknown>) => {
  await send()
  notifyTaskSubmitted()
}

/** 应用与运行环境列表，含安装弹窗 */
export default function ItemTable({ error, onRetry, status, show, ...props }: ItemTableProps) {
  const navigate = useNavigate()
  const { isMobile } = useResponsive()
  const [installOpen, setInstallOpen] = useState(false)
  const [installing, setInstalling] = useState<Item>()

  const badges: Record<string, BadgeProps> = {
    running: { status: 'success', text: $gettext('Running') },
    stopped: { status: 'default', text: $gettext('Stopped') },
    partial: { status: 'warning', text: $gettext('Partial') },
  }

  const manage = ({ path, name }: Item) => navigate(path, { state: { title: name } })

  const handleInstall = (item: Item) => {
    setInstalling(item)
    setInstallOpen(true)
  }

  const columns: (DataTableColumn<Item> | false | undefined)[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: isMobile ? 170 : 240,
      render: (_, row) => <NameCell item={row} onManage={() => manage(row)} />,
    },
    status && {
      title: $gettext('Status'),
      key: 'status',
      width: 130,
      render: (_, row) => {
        const badge = badges[row.status ?? '']
        return badge ? <Badge {...badge} /> : '-'
      },
    },
    {
      title: $gettext('Version'),
      key: 'version',
      width: 200,
      render: (_, row) => <VersionCell item={row} />,
    },
    show && {
      title: $gettext('Show in Home'),
      key: 'show',
      width: 140,
      render: (_, { installed, show, icon }) =>
        installed && show !== undefined ? (
          <AppSwitch size="small" value={show} onChange={(next) => updateShow(icon, next)} />
        ) : (
          '-'
        ),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 240,
      render: (_, row) => (
        <RowActions
          actions={
            row.installed
              ? [
                  { key: 'manage', label: $gettext('Manage'), onClick: () => manage(row) },
                  row.updatable && {
                    key: 'update',
                    label: $gettext('Update'),
                    confirm: {
                      title: $gettext('Confirm Update'),
                      content: row.updateContent,
                      okText: $gettext('Update'),
                    },
                    onClick: () => submit(row.update),
                  },
                  {
                    key: 'uninstall',
                    label: $gettext('Uninstall'),
                    danger: true,
                    confirm: {
                      title: row.uninstallWarning
                        ? row.uninstallContent
                        : $gettext('Confirm Uninstall'),
                      content: row.uninstallWarning ?? row.uninstallContent,
                      okText: $gettext('Uninstall'),
                      countdown: 5,
                    },
                    onClick: () => submit(row.uninstall),
                  },
                ]
              : [
                  {
                    key: 'install',
                    label: $gettext('Install'),
                    onClick: () => handleInstall(row),
                  },
                ]
          }
        />
      ),
    },
  ]

  return (
    <>
      {error ? (
        <LoadError error={error} onRetry={onRetry} />
      ) : (
        <DataTable rowKey="key" striped columns={columns.filter((column) => !!column)} {...props} />
      )}
      <VersionModal open={installOpen} onOpenChange={setInstallOpen} item={installing} />
    </>
  )
}

function NameCell({ item, onManage }: { item: Item; onManage: () => void }) {
  const { type, icon, name, description, installed } = item

  return (
    <Flex align="center" className="gap-2 md:gap-3">
      <LocalIcon type={type} name={icon} size={28} className="shrink-0" />
      <StackedCell note={description} onClick={installed ? onManage : undefined}>
        {name}
      </StackedCell>
    </Flex>
  )
}

/** 可更新时写明新旧版本，未安装的显示将要安装的版本 */
function VersionCell({ item }: { item: Item }) {
  const { installed, updatable, installedVersion, latestVersion } = item
  if (updatable) return <Tag color="green">{`${installedVersion} → ${latestVersion}`}</Tag>
  if (installed) return installedVersion || '-'
  return <Typography.Text type="secondary">{latestVersion || '-'}</Typography.Text>
}
