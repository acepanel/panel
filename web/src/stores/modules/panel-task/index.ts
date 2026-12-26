import { create } from 'zustand'

export type QueueTaskStatus = 'waiting' | 'running' | 'finished' | 'failed' | 'canceled'

export interface QueueTask {
  id: number
  name: string
  status: QueueTaskStatus
  /** 日志路径，任务开始执行后才有 */
  log: string
  /** 执行中的为开始时间，已结束的为结束时间 */
  updated_at: string
}

export const isActiveTask = ({ status }: Pick<QueueTask, 'status'>) =>
  status === 'waiting' || status === 'running'

interface PanelTaskState {
  open: boolean
  /** 手动选中的任务，缺省跟随正在执行的 */
  selectedId?: number
  /** 尚未提示结果的任务 */
  tracked: number[]
  /** 打开任务中心，传 id 时停在该任务 */
  show: (id?: number) => void
  track: (ids: number[]) => void
}

/** 后台任务中心，任务本身由顶栏的 TaskStatus 轮询 */
export const usePanelTaskStore = create<PanelTaskState>()((set) => ({
  open: false,
  tracked: [],
  show: (selectedId) => set({ open: true, selectedId }),
  track: (ids) => set(({ tracked }) => ({ tracked: [...new Set([...tracked, ...ids])] })),
}))
