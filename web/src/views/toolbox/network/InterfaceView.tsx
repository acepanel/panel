import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Flex, Tooltip } from 'antd'
import { useRef, useState } from 'react'

import toolboxNetwork, {
  type NetworkInterface,
  type NetworkInterfaces,
} from '@/api/panel/toolbox-network'
import AppButton from '@/components/system/AppButton'
import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import RowActions from '@/components/system/RowActions'
import StackedCell from '@/components/system/StackedCell'
import { useRetained } from '@/hooks/useRetained'
import { message } from '@/utils/feedback'
import { $gettext, $pgettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import NoteExtra from '../NoteExtra'
import InterfaceForm from './InterfaceForm'

const interfacesKey = ['toolbox-network', 'interfaces']

const managerName = (manager: string) => (manager === 'networkmanager' ? 'NetworkManager' : manager)

const typeLabel = (type: string) => {
  switch (type) {
    case 'ethernet':
      return $gettext('Ethernet')
    case 'wifi':
      return $gettext('Wi-Fi')
    case 'bond':
      return $gettext('Bond')
    case 'bridge':
      return $gettext('Bridge')
    case 'vlan':
      return $gettext('VLAN')
    default:
      return type
  }
}

const reasonLabel = (reason: string) => {
  switch (reason) {
    case 'unsupported network manager':
      return $gettext('Unsupported network manager')
    case 'no active NetworkManager connection profile':
      return $gettext('No active NetworkManager connection profile')
    case 'failed to read NetworkManager connection profile':
      return $gettext('Failed to read NetworkManager connection profile')
    case 'no matching netplan interface definition':
      return $gettext('No matching netplan interface definition')
    case 'multiple netplan interface definitions match this interface':
      return $gettext('Multiple netplan interface definitions match this interface')
    case 'no matching ifupdown interface definition':
      return $gettext('No matching ifupdown interface definition')
    case 'ifupdown mapping configuration cannot be edited safely':
      return $gettext('The ifupdown mapping configuration cannot be edited safely')
    case 'ifupdown interface is defined in multiple files':
      return $gettext('The ifupdown interface is defined in multiple files')
    case 'ifupdown inheritance cannot be edited safely':
      return $gettext('The ifupdown inheritance configuration cannot be edited safely')
    case 'ifupdown interface has interleaved definitions':
      return $gettext('The ifupdown interface has interleaved definitions')
    default:
      return reason
  }
}

export default function InterfaceView() {
  const [open, setOpen] = useState(false)
  const [editItem, setEditItem] = useState<NetworkInterface>()
  // 超时未确认时服务端自动回滚变更
  const [countdown, setCountdown] = useState(0)
  const timer = useRef<ReturnType<typeof setInterval>>(undefined)

  const { data, error, isLoading, isFetching, refetch } = useQuery<NetworkInterfaces>({
    queryKey: interfacesKey,
    queryFn: () => muteAlert(() => toolboxNetwork.interfaces()),
  })

  useRetained(() => () => clearInterval(timer.current))

  /** 变更已保留或回滚，立即收起提示 */
  const settle = () => {
    clearInterval(timer.current)
    setCountdown(0)
    queryClient.setQueryData<NetworkInterfaces>(
      interfacesKey,
      (prev) => prev && { ...prev, pending: false },
    )
    void queryClient.invalidateQueries({ queryKey: interfacesKey })
  }

  const startCountdown = (seconds: number) => {
    clearInterval(timer.current)
    // 浏览器会放慢后台页面的定时器，按截止时间计算
    const deadline = Date.now() + seconds * 1000
    setCountdown(seconds)
    timer.current = setInterval(() => {
      const remain = Math.ceil((deadline - Date.now()) / 1000)
      if (remain > 0) {
        setCountdown(remain)
        return
      }
      settle()
      message.warning($gettext('Change was not confirmed in time and has been rolled back'))
    }, 1000)
  }

  const handleKeep = async () => {
    await toolboxNetwork.confirmInterface()
    settle()
    message.success($gettext('Change confirmed'))
  }

  const handleRollback = async () => {
    await toolboxNetwork.rollbackInterface()
    settle()
    message.success($gettext('Change rolled back'))
  }

  const handleApplied = (confirmTimeout: number) => {
    startCountdown(confirmTimeout)
    void queryClient.invalidateQueries({ queryKey: interfacesKey })
  }

  const handleConfigure = (row: NetworkInterface) => {
    setEditItem(row)
    setOpen(true)
  }

  const columns: DataTableColumn<NetworkInterface>[] = [
    {
      title: $gettext('Interface'),
      key: 'name',
      width: 155,
      render: (_, row) => (
        <StackedCell
          note={typeLabel(row.type)}
          onClick={row.editable ? () => handleConfigure(row) : undefined}
        >
          {row.name}
        </StackedCell>
      ),
    },
    {
      title: $gettext('Status'),
      key: 'state',
      width: 120,
      render: (_, row) =>
        row.state === 'up' ? (
          <Badge status="success" text={$pgettext('network interface', 'Up')} />
        ) : (
          <Badge status="default" text={$gettext('Down')} />
        ),
    },
    {
      title: $gettext('IPv4'),
      key: 'current_ipv4',
      width: 170,
      className: 'whitespace-pre-line tabular-nums',
      render: (_, row) => row.current_ipv4.addresses.join('\n') || '-',
    },
    {
      title: $gettext('IPv6'),
      key: 'current_ipv6',
      minWidth: 180,
      className: 'whitespace-pre-line wrap-anywhere tabular-nums',
      render: (_, row) => row.current_ipv6.addresses.join('\n') || '-',
    },
    {
      title: $gettext('MAC'),
      key: 'mac',
      width: 170,
      className: 'tabular-nums',
      render: (_, row) => row.mac || '-',
    },
    {
      title: $gettext('MTU'),
      key: 'current_mtu',
      dataIndex: 'current_mtu',
      width: 80,
      align: 'end',
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 110,
      render: (_, row) => (
        <Tooltip title={reasonLabel(row.reason)}>
          <span className="inline-block">
            <RowActions
              actions={[
                {
                  key: 'configure',
                  label: $gettext('Configure'),
                  disabled: !row.editable,
                  onClick: () => handleConfigure(row),
                },
              ]}
            />
          </span>
        </Tooltip>
      ),
    },
  ]

  return (
    <>
      {(countdown > 0 || data?.pending) && (
        <Alert
          showIcon
          type="warning"
          // 手机上按钮另起一行
          className="mb-4 max-md:flex-wrap"
          classNames={{ section: 'max-md:basis-4/5', actions: 'max-md:ms-auto max-md:mt-2' }}
          title={
            countdown > 0
              ? $gettext(
                  'Network configuration changed. Confirm within %{ seconds }s to keep it, otherwise it will be rolled back automatically.',
                  { seconds: countdown },
                )
              : $gettext('A network configuration change is waiting for confirmation.')
          }
          action={
            <Flex gap="small">
              <AppButton size="small" type="primary" onClick={handleKeep}>
                {$gettext('Keep change')}
              </AppButton>
              <AppButton size="small" onClick={handleRollback}>
                {$gettext('Roll back now')}
              </AppButton>
            </Flex>
          }
        />
      )}
      {data?.manager === 'unsupported' && (
        <Alert
          showIcon
          type="warning"
          className="mb-4"
          title={$gettext('Unsupported network manager')}
        />
      )}
      <NoteExtra
        note={
          data &&
          data.manager !== 'unsupported' &&
          $gettext('Current network manager: %{ manager }', { manager: managerName(data.manager) })
        }
        loading={isFetching}
        onRefresh={refetch}
      />
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <DataTable
          rowKey="name"
          striped
          loading={isLoading}
          columns={columns}
          dataSource={data?.items ?? []}
        />
      )}
      <AppModal
        open={open}
        onOpenChange={setOpen}
        title={`${$gettext('Configure')} - ${editItem?.name}`}
      >
        <InterfaceForm
          editItem={editItem!}
          autoDns={data?.manager !== 'ifupdown'}
          onApplied={handleApplied}
          onClose={() => setOpen(false)}
        />
      </AppModal>
    </>
  )
}
