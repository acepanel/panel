import { useQuery } from '@tanstack/react-query'
import { Button, Card, Empty, Flex, Statistic, Typography } from 'antd'

import php from '@/api/panel/environment/php'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import LoadState from '@/components/system/LoadState'
import RefreshButton from '@/components/system/RefreshButton'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

interface OpcacheTabProps {
  slug: number
  /** 未启用时去安装模块 */
  onOpenModules: () => void
}

export default function OpcacheTab({ slug, onOpenModules }: OpcacheTabProps) {
  const queryKey = ['php', 'opcache', slug]
  const { data, error, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () => muteAlert(() => php.opcache(slug)),
  })
  const enabled = !error && data?.enabled

  const handleReset = async () => {
    await php.resetOpcache(slug)
    void queryClient.invalidateQueries({ queryKey })
    message.success($gettext('Reset successfully'))
  }

  const renderStatistics = () => {
    if (error || !data) return <LoadState error={error} onRetry={refetch} />
    if (!data.enabled) {
      return (
        <Empty description={data.message}>
          <Button type="primary" onClick={onOpenModules}>
            {$gettext('Module Management')}
          </Button>
        </Empty>
      )
    }
    return (
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-x-12 min-[1800px]:grid-cols-6">
        <Statistic title={$gettext('Hit Rate')} value={data.hit_rate} suffix="%" />
        <Statistic title={$gettext('Hits')} value={data.hits} />
        <Statistic title={$gettext('Misses')} value={data.misses} />
        <Statistic title={$gettext('Cached Scripts')} value={data.cached_scripts} />
        <Statistic
          title={$gettext('Cached Keys')}
          value={`${data.cached_keys.toLocaleString()} / ${data.max_cached_keys.toLocaleString()}`}
        />
        <Statistic title={$gettext('OOM Restarts')} value={data.oom_restarts} />
      </div>
    )
  }

  return (
    <Flex vertical gap="medium">
      <Card
        title={$gettext('Cache Statistics')}
        extra={
          <Flex gap="small">
            {enabled && (
              <ConfirmDialog
                title={$gettext('Confirm Reset')}
                content={$gettext(
                  'Resetting will clear all cached scripts, performance may fluctuate briefly. Are you sure?',
                )}
                okText={$gettext('Reset')}
                onConfirm={handleReset}
              >
                <AppButton>{$gettext('Reset OPcache')}</AppButton>
              </ConfirmDialog>
            )}
            <RefreshButton loading={isFetching} onClick={() => refetch()} />
          </Flex>
        }
      >
        {renderStatistics()}
      </Card>
      {enabled && (
        // 三张卡片的数字上下对齐
        <div className="grid gap-4 min-[1800px]:grid-cols-2">
          <Card title={$gettext('Memory')}>
            <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-x-12">
              <Statistic title={$gettext('Used')} value={data.memory_used} />
              <Statistic title={$gettext('Free')} value={data.memory_free} />
              <Statistic
                title={$gettext('Wasted')}
                value={`${data.memory_wasted} (${data.wasted_percent}%)`}
              />
            </div>
          </Card>
          <Card title="JIT">
            {data.jit_enabled ? (
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3 md:gap-x-12">
                <Statistic title={$gettext('Buffer Size')} value={data.jit_buffer_size} />
                <Statistic title={$gettext('Buffer Free')} value={data.jit_buffer_free} />
              </div>
            ) : (
              <Typography.Text type="secondary">{$gettext('JIT is not enabled')}</Typography.Text>
            )}
          </Card>
        </div>
      )}
    </Flex>
  )
}
