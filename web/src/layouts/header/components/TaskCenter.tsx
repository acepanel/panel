import {
  ArrowLeftOutlined,
  CheckCircleFilled,
  ClockCircleOutlined,
  CloseCircleFilled,
  LoadingOutlined,
  MinusCircleFilled,
} from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { useInterval } from 'ahooks'
import { Button, Empty, Flex, Typography } from 'antd'
import clsx from 'clsx'
import dayjs from 'dayjs'
import { useState, type ReactNode } from 'react'

import task from '@/api/panel/task'
import RealtimeLog from '@/components/common/RealtimeLog'
import AppButton from '@/components/system/AppButton'
import AppModal from '@/components/system/AppModal'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import LoadState from '@/components/system/LoadState'
import { useResponsive } from '@/hooks/useResponsive'
import { isActiveTask, usePanelTaskStore, type QueueTask, type QueueTaskStatus } from '@/stores'
import { formatDateTime, formatDuration } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { openPage } from '@/utils/navigation'
import { queryClient } from '@/utils/query'
import { taskStatusMeta } from '@/utils/task'

const RECENT_LIMIT = 20

const icons: Record<QueueTaskStatus, ReactNode> = {
  waiting: <ClockCircleOutlined className="text-text-tertiary" />,
  running: <LoadingOutlined className="text-brand" />,
  finished: <CheckCircleFilled className="text-success" />,
  failed: <CloseCircleFilled className="text-error" />,
  canceled: <MinusCircleFilled className="text-text-tertiary" />,
}

const close = () => usePanelTaskStore.setState({ open: false })
const select = (selectedId?: number) => usePanelTaskStore.setState({ selectedId })

interface TaskCenterProps {
  /** 等待中和执行中的任务，按执行顺序 */
  active: QueueTask[]
}

/** 查看后台任务的进度与日志，关闭不影响任务执行 */
export default function TaskCenter({ active }: TaskCenterProps) {
  const open = usePanelTaskStore((state) => state.open)

  return (
    <AppModal
      fill
      size="lg"
      open={open}
      onOpenChange={close}
      mask={{ closable: true }}
      title={$gettext('Panel Tasks')}
    >
      <Tasks active={active} />
    </AppModal>
  )
}

function Tasks({ active }: TaskCenterProps) {
  const { isMobile } = useResponsive()
  const selectedId = usePanelTaskStore((state) => state.selectedId)
  // 打开时未结束的首个任务，之后的才算打开期间的结果
  const [since] = useState(() => active[0]?.id ?? Infinity)
  const { data, error, refetch } = useQuery<{ items: QueueTask[] }>({
    queryKey: ['task', 'list', 1, RECENT_LIMIT],
    queryFn: () => muteAlert(() => task.list(1, RECENT_LIMIT)),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />

  // 列表刷新前，刚结束的任务仍按执行中显示
  const others = data.items.filter(({ id }) => !active.some((item) => item.id === id))
  const running = [...others.filter(isActiveTask).toReversed(), ...active]
  const recent = others.filter((item) => !isActiveTask(item))
  const tasks = [...running, ...recent]
  if (!tasks.length) return <Empty description={$gettext('No data')} className="m-auto" />

  const selected = tasks.find(({ id }) => id === selectedId)
  const current =
    selected ??
    // 停在失败的任务上，不自动跳到下一个
    recent.findLast(({ id, status }) => status === 'failed' && id >= since) ??
    running.find(({ status }) => status === 'running') ??
    tasks[0]!

  const renderGroup = (title: string, items: QueueTask[]) =>
    items.length > 0 && (
      <Flex vertical className="gap-1">
        <Typography.Text type="secondary" className="px-3 text-xs">
          {title}
        </Typography.Text>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            className={clsx(
              'flex w-full cursor-pointer items-start gap-2 rounded-md px-3 py-2 text-start transition-colors',
              !isMobile && item.id === current.id ? 'bg-brand-subtle' : 'hover:bg-bg-subtle',
            )}
            onClick={() => select(item.id)}
          >
            <span className="shrink-0">{icons[item.status]}</span>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 break-words">{item.name}</span>
              <span className="block text-xs text-text-secondary">
                <TaskMeta task={item} />
              </span>
            </span>
          </button>
        ))}
      </Flex>
    )

  const list = (
    <Flex vertical className="gap-2 max-md:min-h-0 max-md:flex-1 md:w-60 md:shrink-0">
      <Flex vertical className="min-h-0 flex-1 cus-scroll-y gap-4">
        {renderGroup($gettext('In Progress'), running)}
        {renderGroup($gettext('Recent'), recent)}
      </Flex>
      <Button
        type="link"
        className="shrink-0"
        onClick={() => {
          close()
          openPage('/task', 'task')
        }}
      >
        {$gettext('View All')}
      </Button>
    </Flex>
  )
  // 手机上先列出任务，点开再看日志
  if (isMobile && !selected) return list

  return (
    <Flex vertical={isMobile} className="min-h-0 flex-1 gap-4 max-md:gap-2">
      {isMobile ? (
        <Button
          type="text"
          icon={<ArrowLeftOutlined />}
          className="self-start"
          onClick={() => select()}
        >
          {$gettext('Back')}
        </Button>
      ) : (
        list
      )}
      <RealtimeLog
        path={current.log}
        className="min-h-0 min-w-0 flex-1"
        title={
          <div className="min-w-40 flex-1">
            <Typography.Text strong ellipsis={{ tooltip: current.name }} className="block">
              {current.name}
            </Typography.Text>
            <span className="text-xs text-text-secondary">
              <TaskMeta task={current} />
            </span>
          </div>
        }
        actions={isActiveTask(current) && <CancelButton task={current} />}
      />
    </Flex>
  )
}

/** 状态，以及已执行的时长或结束时间 */
function TaskMeta({ task: { status, updated_at } }: { task: QueueTask }) {
  const [now, setNow] = useState(Date.now)
  useInterval(() => setNow(Date.now()), status === 'running' ? 1000 : undefined)

  const { text } = taskStatusMeta()[status]
  if (status === 'waiting') return text
  if (status !== 'running') return `${text} · ${formatDateTime(updated_at, 'MM-DD HH:mm')}`
  // 浏览器与服务器的时钟可能有偏差
  const elapsed = Math.max(0, now - dayjs(updated_at).valueOf())
  return `${text} · ${formatDuration(elapsed / 1000)}`
}

function CancelButton({ task: { id, name } }: { task: QueueTask }) {
  const handleCancel = async () => {
    await task.cancel(id)
    void queryClient.invalidateQueries({ queryKey: ['task'] })
    message.success($gettext('Canceled successfully'))
  }

  return (
    <ConfirmDialog
      type="danger"
      placement="bottomRight"
      title={$gettext('Cancel Task')}
      content={$gettext('Are you sure you want to cancel task %{ name }?', { name })}
      onConfirm={handleCancel}
    >
      <AppButton danger size="small">
        {$gettext('Cancel Task')}
      </AppButton>
    </ConfirmDialog>
  )
}
