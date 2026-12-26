import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type QueueTaskStatus = 'waiting' | 'running' | 'finished' | 'failed' | 'canceled'

export interface QueueTask {
  id: number
  name: string
  status: QueueTaskStatus
  /** 日志路径，任务开始执行后才有 */
  log: string
}

interface TaskQueueState {
  tasks: QueueTask[]
  /** 本轮已完成的数量 */
  finished: number
  show: boolean
  minimized: boolean
  /** 手动选中或刚失败的任务，缺省跟随正在执行的 */
  selectedId?: number
  /** 加入后窗口停靠在右下角，不挡住文件列表 */
  add: (task: QueueTask) => void
  open: () => void
  /** 按查询结果更新 ids 对应的任务，失败的保留并展开窗口显示日志 */
  sync: (ids: number[], fresh: QueueTask[]) => void
}

export const selectActiveTasks = ({ tasks }: Pick<TaskQueueState, 'tasks'>) =>
  tasks.filter(({ status }) => status === 'waiting' || status === 'running')

// 持久化以便重新打开后继续跟踪
export const useTaskQueueStore = create<TaskQueueState>()(
  persist(
    (set) => ({
      tasks: [],
      finished: 0,
      show: false,
      minimized: false,
      selectedId: undefined,
      add: ({ id, name, status, log }) =>
        set((state) => {
          // 上一轮已提示过的失败任务不再保留
          const active = selectActiveTasks(state)
          return {
            tasks: [...active, { id, name, status, log }],
            finished: active.length ? state.finished : 0,
            show: true,
            minimized: true,
          }
        }),
      open: () => set({ show: true, minimized: false }),
      sync: (ids, fresh) =>
        set((state) => {
          const queried = new Map(fresh.map((task) => [task.id, task]))
          let { finished } = state
          const tasks = state.tasks.flatMap((task) => {
            if (!ids.includes(task.id)) return [task]
            const next = queried.get(task.id)
            if (!next || next.status === 'canceled') return []
            if (next.status === 'finished') {
              finished += 1
              return []
            }
            return [{ ...task, status: next.status, log: next.log }]
          })
          const failed = tasks.find(({ id, status }) => ids.includes(id) && status === 'failed')
          if (!failed) return { tasks, finished }
          return { tasks, finished, selectedId: failed.id, show: true, minimized: false }
        }),
    }),
    { name: 'task-queue' },
  ),
)
