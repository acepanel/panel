import { LoadingOutlined, ProfileOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Badge, Button } from 'antd'
import { lazy, Suspense, useEffect, useState } from 'react'

import task from '@/api/panel/task'
import { usePx } from '@/design/scale'
import { useResponsive } from '@/hooks/useResponsive'
import { isActiveTask, usePanelTaskStore, type QueueTask } from '@/stores'
import { message, notification } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

const TaskCenter = lazy(() => import('./TaskCenter'))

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
  'file',
  'task',
]

/** 取一次结束任务的结果，提示后刷新相关列表 */
async function settle(ids: number[]) {
  const tasks: QueueTask[] = await task.query(ids).catch(() => [])
  const { open, show, track } = usePanelTaskStore.getState()
  // 提交前发出的状态查询里没有刚提交的任务
  track(tasks.filter(isActiveTask).map(({ id }) => id))
  void queryClient.invalidateQueries({
    predicate: ({ queryKey: [module, method] }) =>
      // 正在预览的文件不重新载入
      affected.includes(module as string) && !(module === 'file' && method === 'content'),
  })
  // 任务中心里能直接看到结果
  if (open) return
  for (const { id, name, status } of tasks) {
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

/** 轮询未结束的任务，任务从中消失即已结束 */
function useActiveTasks() {
  const { data, dataUpdatedAt } = useQuery<{ tasks: QueueTask[] }>({
    queryKey: ['task', 'status'],
    queryFn: () => task.status(),
    refetchInterval: ({ state }) => (state.data?.tasks.length ? 1000 : 3000),
    refetchOnWindowFocus: true,
  })

  useEffect(() => {
    if (!data) return
    const active = data.tasks.map(({ id }) => id)
    const ended = usePanelTaskStore.getState().tracked.filter((id) => !active.includes(id))
    usePanelTaskStore.setState({ tracked: active })
    if (ended.length > 0) void settle(ended)
    // 很快结束的任务不会出现在结果里，内容没变时也要检查
  }, [data, dataUpdatedAt])

  return data?.tasks ?? []
}

/** 有任务时显示正在执行的任务名，点开任务中心 */
export default function TaskStatus() {
  const { isMobile } = useResponsive()
  const { open, show } = usePanelTaskStore()
  const [mounted, setMounted] = useState(false)
  const tasks = useActiveTasks()
  const px = usePx()
  if (open && !mounted) setMounted(true)
  const current = tasks.find(({ status }) => status === 'running') ?? tasks[0]

  return (
    <>
      {current && !isMobile ? (
        <Button
          color="primary"
          variant="filled"
          icon={<LoadingOutlined />}
          className="max-w-60"
          classNames={{ content: 'truncate' }}
          title={$gettext('Panel Tasks')}
          onClick={() => show()}
        >
          {current.name}
          {tasks.length > 1 && ` (+${tasks.length - 1})`}
        </Button>
      ) : (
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
      )}
      {mounted && (
        <Suspense>
          <TaskCenter active={tasks} />
        </Suspense>
      )}
    </>
  )
}
