import { create } from 'zustand'

import type { QueueTask } from '../task-queue'

interface PanelTaskState {
  open: boolean
  minimized: boolean
  /** 手动选中的任务，缺省跟随正在执行的 */
  selectedId?: number
  /** 本次打开面板期间结束的任务，最近的在前 */
  recent: QueueTask[]
  /** 打开任务窗口，传 id 时停在该任务 */
  show: (id?: number) => void
  addRecent: (tasks: QueueTask[]) => void
}

const RECENT_LIMIT = 20

/** 后台任务窗口，任务本身由顶栏的 TaskStatus 轮询 */
export const usePanelTaskStore = create<PanelTaskState>()((set) => ({
  open: false,
  minimized: false,
  recent: [],
  show: (selectedId) => set({ open: true, minimized: false, selectedId }),
  addRecent: (tasks) =>
    set(({ recent }) => ({ recent: [...tasks, ...recent].slice(0, RECENT_LIMIT) })),
}))
