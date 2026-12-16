export type QueueTaskStatus = 'waiting' | 'running' | 'finished' | 'failed' | 'canceled'

export interface QueueTask {
  id: number
  name: string
  status: QueueTaskStatus
  log: string // 日志路径，任务开始执行后才有
}

// 文件管理提交的后台任务，持久化以便重新打开后继续跟踪
export const useTaskQueueStore = defineStore('task-queue', {
  state: () => ({
    tasks: [] as QueueTask[],
    finished: 0, // 本轮已完成的数量
    show: false,
    minimized: false,
  }),
  getters: {
    active: (state) => state.tasks.filter((t) => t.status === 'waiting' || t.status === 'running'),
  },
  actions: {
    // 加新任务时清掉上一轮已提示过的失败任务
    add({ id, name, status, log }: QueueTask) {
      if (!this.active.length) this.finished = 0
      this.tasks = [...this.active, { id, name, status, log }]
      this.open()
    },
    open() {
      this.show = true
      this.minimized = false
    },
    // 完成、取消和查不到的移出队列，失败的保留以查看日志
    sync(ids: number[], fresh: QueueTask[]) {
      const map = new Map(fresh.map((t) => [t.id, t]))
      this.tasks = this.tasks.flatMap((t) => {
        const f = map.get(t.id)
        if (!ids.includes(t.id)) return [t]
        if (!f || f.status === 'canceled') return []
        if (f.status === 'finished') {
          this.finished++
          return []
        }
        return [{ ...t, status: f.status, log: f.log }]
      })
    },
  },
  persist: true,
})
