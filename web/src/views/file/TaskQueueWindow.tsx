import { useEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'

import task from '@/api/panel/task'
import TaskWindow from '@/components/common/TaskWindow'
import { selectActiveTasks, useTaskQueueStore, useUserStore, type QueueTask } from '@/stores'
import { message } from '@/utils/feedback'
import { $gettext, $ngettext } from '@/utils/gettext'

import { refreshFiles } from './fileOps'

const POLL_INTERVAL = 1000

const activeTasks = () => selectActiveTasks(useTaskQueueStore.getState())
const reset = () => useTaskQueueStore.setState(useTaskQueueStore.getInitialState())

// 全部结束时剩下的是失败任务，保留以便查看日志
const settle = () => {
  const { tasks, finished } = useTaskQueueStore.getState()
  const n = tasks.length
  if (n) {
    message.error($ngettext('%{ n } task failed', '%{ n } tasks failed', n, { n }))
    return
  }
  reset()
  if (finished) message.success($gettext('All tasks completed'))
}

let polling = false

/** 查询到全部任务结束为止，离开文件页面后继续，结果照常提示 */
async function pollTasks() {
  if (polling) return
  polling = true
  while (activeTasks().length && useUserStore.getState().id) {
    const ids = activeTasks().map(({ id }) => id)
    const fresh: QueueTask[] | null = await task.query(ids).catch(() => null)
    if (fresh) {
      useTaskQueueStore.getState().sync(ids, fresh)
      const active = activeTasks().length
      // 有任务结束时结果文件已生成
      if (active < ids.length) void refreshFiles()
      if (!active) settle()
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL))
  }
  polling = false
}

export default function TaskQueueWindow() {
  const { tasks, show, minimized, selectedId } = useTaskQueueStore(
    useShallow(({ tasks, show, minimized, selectedId }) => ({
      tasks,
      show,
      minimized,
      selectedId,
    })),
  )
  const busy = useTaskQueueStore((state) => selectActiveTasks(state).length > 0)

  useEffect(() => {
    if (busy) void pollTasks()
  }, [busy])

  // 没有进行中的任务时，关闭即清空队列
  const handleOpenChange = (open: boolean) => {
    if (open || activeTasks().length) useTaskQueueStore.setState({ show: open })
    else reset()
  }

  return (
    <TaskWindow
      open={show}
      onOpenChange={handleOpenChange}
      minimized={minimized}
      onMinimizedChange={(value) => useTaskQueueStore.setState({ minimized: value })}
      tasks={tasks}
      selectedId={selectedId}
      onSelect={(id) => useTaskQueueStore.setState({ selectedId: id })}
      title={`${$gettext('Task Queue')} (${tasks.length})`}
    />
  )
}
