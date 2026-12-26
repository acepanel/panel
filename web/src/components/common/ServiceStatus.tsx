import { useQuery } from '@tanstack/react-query'
import { Badge, Card, Flex, Typography } from 'antd'
import { useState } from 'react'

import systemctl from '@/api/panel/systemctl'
import AppButton from '@/components/system/AppButton'
import AppSwitch from '@/components/system/AppSwitch'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import LoadError from '@/components/system/LoadError'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { useServiceRunning } from '@/hooks/useServiceRunning'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

interface ServiceStatusProps {
  service: string
  /** 一页有多个服务时用来区分 */
  title?: string
  showReload?: boolean
}

/** 服务状态、启停与自启动，占一行 */
export default function ServiceStatus({ service, title, showReload }: ServiceStatusProps) {
  const [acting, run] = useAsyncPending()
  const [actingText, setActingText] = useState('')
  const status = useServiceRunning(service)
  const enabled = useQuery({
    queryKey: ['systemctl', 'isEnabled', service],
    queryFn: () => muteAlert(() => systemctl.isEnabled(service)),
  })
  const running = !!status.data
  const failed = [status, enabled].filter(({ error }) => error)

  // 无论成败都重取一次状态，取到前按钮保持原样
  const act = (method: (service: string) => Promise<unknown>, actingText: string, okText: string) =>
    run(async () => {
      setActingText(actingText)
      try {
        await method(service)
        message.success(okText)
      } finally {
        await status.refetch()
        void queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[1] === 'load' })
      }
    })

  const handleStart = () =>
    act(systemctl.start, $gettext('Starting...'), $gettext('Started successfully'))
  const handleStop = () =>
    act(systemctl.stop, $gettext('Stopping...'), $gettext('Stopped successfully'))
  const handleRestart = () =>
    act(systemctl.restart, $gettext('Restarting...'), $gettext('Restarted successfully'))
  const handleReload = () =>
    act(systemctl.reload, $gettext('Reloading...'), $gettext('Reloaded successfully'))

  const handleEnabled = async (checked: boolean) => {
    try {
      await (checked ? systemctl.enable(service) : systemctl.disable(service))
      message.success(
        checked
          ? $gettext('Autostart enabled successfully')
          : $gettext('Autostart disabled successfully'),
      )
    } finally {
      await enabled.refetch()
    }
  }

  const renderBadge = () => {
    if (acting) return <Badge status="processing" text={actingText} />
    if (status.isPending) return <Badge status="processing" text={$gettext('Loading...')} />
    return running ? (
      <Badge status="success" text={$gettext('Running')} />
    ) : (
      <Badge status="default" text={$gettext('Stopped')} />
    )
  }

  if (failed.length) {
    return (
      <Card title={title}>
        <LoadError
          error={failed[0]!.error!}
          onRetry={() => Promise.all(failed.map(({ refetch }) => refetch()))}
        />
      </Card>
    )
  }

  return (
    <Card>
      <Flex wrap align="center" className="min-h-8 gap-x-6 gap-y-2">
        <Flex align="center" gap="small">
          {title && (
            // 上下几个服务的状态对齐
            <Typography.Text strong className="min-w-24">
              {title}
            </Typography.Text>
          )}
          {renderBadge()}
        </Flex>
        <Flex wrap gap="small" className="max-md:order-1 max-md:w-full">
          {!status.isPending && !running && (
            <AppButton type="primary" onClick={handleStart}>
              {$gettext('Start')}
            </AppButton>
          )}
          {running && (
            <>
              <AppButton disabled={acting} onClick={handleRestart}>
                {$gettext('Restart')}
              </AppButton>
              {showReload && (
                <AppButton disabled={acting} onClick={handleReload}>
                  {$gettext('Reload')}
                </AppButton>
              )}
              <ConfirmDialog
                content={$gettext('Are you sure you want to stop %{ service }?', { service })}
                okText={$gettext('Stop')}
                onConfirm={handleStop}
              >
                <AppButton disabled={acting}>{$gettext('Stop')}</AppButton>
              </ConfirmDialog>
            </>
          )}
        </Flex>
        <Flex align="center" gap="small" className="ms-auto">
          <span>{$gettext('Autostart')}</span>
          <AppSwitch value={!!enabled.data} disabled={enabled.isPending} onChange={handleEnabled} />
        </Flex>
      </Flex>
    </Card>
  )
}
