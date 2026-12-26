import { Button, type BadgeProps } from 'antd'

import { usePanelTaskStore, type QueueTaskStatus } from '@/stores'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

const key = 'task-submitted'

/** 队列任务状态的文案与徽标 */
export const taskStatusMeta = (): Record<
  QueueTaskStatus,
  { text: string; status: BadgeProps['status'] }
> => ({
  waiting: { text: $gettext('Waiting'), status: 'default' },
  running: { text: $gettext('Running'), status: 'processing' },
  finished: { text: $gettext('Completed'), status: 'success' },
  failed: { text: $gettext('Failed'), status: 'error' },
  canceled: { text: $gettext('Canceled'), status: 'default' },
})

/** 提交后台任务后调用，提示里可打开任务中心。结果由顶栏的 TaskStatus 通知，可能很快结束的须传入任务 */
export function notifyTaskSubmitted(task?: { id: number }) {
  const handleView = () => {
    message.destroy(key)
    usePanelTaskStore.getState().show()
  }

  if (task) usePanelTaskStore.getState().track([task.id])
  void queryClient.invalidateQueries({ queryKey: ['task'] })
  message.success({
    key,
    duration: 5,
    content: (
      <>
        {$gettext('Task submitted, please check progress in background tasks')}
        <Button type="link" size="small" onClick={handleView}>
          {$gettext('View')}
        </Button>
      </>
    ),
  })
}
