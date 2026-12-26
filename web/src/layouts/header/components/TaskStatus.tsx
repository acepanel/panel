import { ProfileOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Badge, Button } from 'antd'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'

import task from '@/api/panel/task'
import { usePx } from '@/design/scale'
import { usePanelTaskStore, useTaskQueueStore, type QueueTask } from '@/stores'
import { message, notification } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

const TaskWindow = lazy(() => import('@/components/common/TaskWindow'))

/** 任务结束后内容可能变化的模块，以 queryKey 首段计 */
const affected = [
  'app',
  'environment',
  'home',
  'php',
  'mysql',
  'mariadb',
  'percona',
  'postgresql',
  'prometheus',
  'container',
  'backup',
  'task',
]

/** 取一次结束任务的结果，提示后刷新相关列表 */
async function settle(ids: number[]) {
  const ended: QueueTask[] = await task.query(ids).catch(() => [])
  const { show, addRecent } = usePanelTaskStore.getState()
  addRecent(ended)
  void queryClient.invalidateQueries({
    predicate: ({ queryKey }) => affected.includes(queryKey[0] as string),
  })
  for (const { id, name, status } of ended) {
    if (status === 'finished') message.success(`${name} - ${$gettext('Completed')}`)
    if (status !== 'failed') continue
    const key = `task-${id}`
    const handleView = () => {
      notification.destroy(key)
      show(id)
    }
    notification.error({
      key,
      duration: 10,
      title: $gettext('Background task failed'),
      description: name,
      actions: (
        <Button size="small" onClick={handleView}>
          {$gettext('View')}
        </Button>
      ),
    })
  }
}

/** 轮询进行中的任务，任务从中消失即已结束 */
function useRunningTasks() {
  const { data } = useQuery<{ tasks: QueueTask[] }>({
    queryKey: ['task', 'status'],
    queryFn: () => task.status(),
    refetchInterval: 3000,
    refetchOnWindowFocus: true,
  })
  const tracked = useRef<number[]>([])

  useEffect(() => {
    if (!data) return
    const ended = tracked.current.filter((id) => !data.tasks.some((item) => item.id === id))
    // 文件任务由 useTaskQueueStore 自己提示
    const queued = useTaskQueueStore.getState().tasks
    tracked.current = data.tasks
      .map(({ id }) => id)
      .filter((id) => !queued.some((item) => item.id === id))
    if (ended.length > 0) void settle(ended)
  }, [data])

  return data?.tasks ?? []
}

export default function TaskStatus() {
  const { open, minimized, selectedId, recent, show } = usePanelTaskStore()
  const [mounted, setMounted] = useState(false)
  const tasks = useRunningTasks()
  const px = usePx()
  if (open && !mounted) setMounted(true)

  return (
    <>
      <Badge
        count={tasks.length}
        size="small"
        color="var(--ant-color-primary)"
        offset={[px(-6), px(10)]}
        className="flex"
      >
        <Button
          type="text"
          size="large"
          icon={<ProfileOutlined />}
          title={$gettext('Panel Tasks')}
          onClick={() => show()}
        />
      </Badge>
      {mounted && (
        <Suspense>
          <TaskWindow
            open={open}
            onOpenChange={(open) => usePanelTaskStore.setState({ open })}
            minimized={minimized}
            onMinimizedChange={(minimized) => usePanelTaskStore.setState({ minimized })}
            selectedId={selectedId}
            onSelect={(selectedId) => usePanelTaskStore.setState({ selectedId })}
            tasks={[...tasks, ...recent.filter(({ id }) => !tasks.some((item) => item.id === id))]}
            title={`${$gettext('Panel Tasks')} (${tasks.length})`}
            emptyText={$gettext('No running tasks')}
          />
        </Suspense>
      )}
    </>
  )
}
