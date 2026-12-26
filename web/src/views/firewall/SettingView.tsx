import { useQuery } from '@tanstack/react-query'
import { Flex, Form } from 'antd'

import firewall from '@/api/panel/firewall'
import safe from '@/api/panel/safe'
import AppSwitch from '@/components/system/AppSwitch'
import FormSection from '@/components/system/FormSection'
import LoadError from '@/components/system/LoadError'
import { confirmAction } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import { statusKey, useEnableWarning } from './shared'

const pingKey = ['safe', 'pingStatus']
const containerPortsKey = ['firewall', 'containerPorts']

export default function SettingView() {
  const enableWarning = useEnableWarning()
  const status = useQuery({
    queryKey: statusKey,
    queryFn: () => muteAlert(() => firewall.status()),
  })
  const ping = useQuery({
    queryKey: pingKey,
    queryFn: () => muteAlert(() => safe.pingStatus()),
  })
  const containerPorts = useQuery({
    queryKey: containerPortsKey,
    queryFn: () => muteAlert(() => firewall.containerPorts()),
  })
  const failed = [status, ping, containerPorts].filter((query) => query.isLoadingError)

  const saveStatus = async (value: boolean) => {
    await firewall.updateStatus(value)
    await queryClient.invalidateQueries({ queryKey: statusKey })
    message.success($gettext('Saved successfully'))
  }

  const handleStatus = (value: boolean) =>
    confirmAction({
      title: $gettext('System Firewall'),
      content: value
        ? enableWarning
        : $gettext(
            'All port, IP and forwarding rules will stop working, and every listening port becomes reachable from outside immediately. Continue?',
          ),
      okText: value ? $gettext('Enable') : $gettext('Stop'),
      onConfirm: () => saveStatus(value),
    })

  const handlePing = async (value: boolean) => {
    await safe.updatePingStatus(value)
    await queryClient.invalidateQueries({ queryKey: pingKey })
    message.success($gettext('Saved successfully'))
  }

  const saveContainerPorts = async (value: boolean) => {
    await firewall.updateContainerPorts(value)
    await queryClient.invalidateQueries({ queryKey: containerPortsKey })
    message.success($gettext('Saved successfully'))
  }

  const handleContainerPorts = (value: boolean) => {
    if (!value) return saveContainerPorts(false)
    return confirmAction({
      title: $gettext('Filter Container Ports'),
      content: $gettext(
        'Ports published by containers that no port or IP rule allows will become unreachable from outside immediately. Continue?',
      ),
      onConfirm: () => saveContainerPorts(true),
    })
  }

  return (
    <Flex vertical gap="medium">
      {failed[0] && (
        <LoadError
          error={failed[0].error}
          onRetry={() => Promise.all(failed.map(({ refetch }) => refetch()))}
        />
      )}
      <FormSection>
        <Form.Item
          layout="vertical"
          label={$gettext('System Firewall')}
          extra={
            status.data &&
            (status.data.name
              ? $gettext('Current firewall: %{ name }', { name: status.data.name })
              : $gettext('No supported firewall detected, please install firewalld or ufw'))
          }
        >
          <AppSwitch
            loading={status.isPending}
            disabled={!status.data?.name}
            value={!!status.data?.running}
            onChange={handleStatus}
          />
        </Form.Item>
        <Form.Item layout="vertical" label={$gettext('Allow Ping')}>
          <AppSwitch
            loading={ping.isPending}
            disabled={ping.isLoadingError}
            value={!!ping.data}
            onChange={handlePing}
          />
        </Form.Item>
        <Form.Item
          layout="vertical"
          label={$gettext('Filter Container Ports')}
          extra={$gettext(
            'Apply port and IP rules to ports published by containers, which otherwise bypass the system firewall',
          )}
        >
          <AppSwitch
            loading={containerPorts.isPending}
            disabled={containerPorts.isLoadingError}
            value={!!containerPorts.data}
            onChange={handleContainerPorts}
          />
        </Form.Item>
      </FormSection>
    </Flex>
  )
}
