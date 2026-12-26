import { create } from 'zustand'

import api from '@/api/panel/file'
import { message } from '@/utils/feedback'
import { dirname, getFilename, joinPath, uniqueNames, type PickedFile } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import { fileIdentifier, isChunked, uploadChunked, uploadWhole } from './transfer'

export type UploadStatus = 'waiting' | 'uploading' | 'paused' | 'done' | 'error' | 'skipped'
export type UploadPriority = 'high' | 'normal' | 'low'
type ConflictPolicy = 'ask' | 'skip' | 'rename' | 'overwrite'
export type ConflictAction = Exclude<ConflictPolicy, 'ask'>

export const STARTABLE = new Set<UploadStatus>(['paused', 'error', 'skipped'])
export const FINISHED = new Set<UploadStatus>(['done', 'skipped'])

export interface UploadItem {
  id: string
  file: File
  /** 相对路径，文件夹上传时含子目录 */
  name: string
  size: number
  /** 服务器上的完整目标路径 */
  target: string
  status: UploadStatus
  priority: UploadPriority
  /** 已上传字节 */
  loaded: number
  /** 每秒字节数 */
  speed: number
  error: string
  /** 覆盖已存在的文件 */
  force: boolean
  /** 已完成同名检查，未完成的不会开始 */
  planned: boolean
  /** 分块上传的文件标识，整文件上传为空 */
  hash: string
}

export interface ConflictItem {
  id: string
  name: string
  /** 已被占用的完整路径 */
  target: string
  newName: string
  action: ConflictAction
}

interface UploadState {
  items: UploadItem[]
  conflictPolicy: ConflictPolicy
  /** 非空时询问同名文件的处理方式 */
  conflictItems: ConflictItem[]
  /** 加入队列并开始，同一目标路径的未完成项不重复加入 */
  add: (files: PickedFile[], dir: string) => void
  /** 继续或重试，不传 ids 时作用于全部，下同 */
  start: (ids?: string[]) => void
  /** 分块上传可断点续传，整文件上传须重头开始 */
  pause: (ids?: string[]) => void
  /** 中止传输并清理服务器上的临时分块 */
  remove: (ids?: string[]) => void
  setPriority: (ids: string[] | undefined, priority: UploadPriority) => void
  clearFinished: () => void
  /** 提交冲突处理结果，null 表示全部跳过 */
  resolveConflicts: (resolved: ConflictItem[] | null) => void
  setConflictPolicy: (policy: ConflictPolicy) => void
}

const FILE_CONCURRENCY = 3
// 进度和速度的刷新间隔
const TICK_MS = 500
const REFRESH_MS = 1000
const PRIORITY_RANK: Record<UploadPriority, number> = { high: 0, normal: 1, low: 2 }

// 传输中的文件
const tasks = new Map<string, AbortController>()
// 进度由定时器批量写入 store，避免表格频繁重渲染
const progress = new Map<string, number>()
let ticker: ReturnType<typeof setInterval> | undefined
let sequence = 0
// 多次开始操作串行处理，避免同时询问多组冲突
let planning = Promise.resolve()
let answerConflicts: ((resolved: ConflictItem[] | null) => void) | undefined
// 本轮完成的数量与仍为失败的文件
let done = 0
const failed = new Set<string>()

// 全局上传队列，关闭弹窗不影响后台上传
export const useUploadStore = create<UploadState>()((set, get) => ({
  items: [],
  conflictPolicy: 'ask',
  conflictItems: [],
  add: (files, dir) => {
    const { items } = get()
    const occupied = new Set(
      items.filter((item) => !FINISHED.has(item.status)).map((item) => item.target),
    )
    const added: UploadItem[] = []
    for (const { file, name } of files) {
      const target = joinPath(dir, name)
      if (occupied.has(target)) continue
      occupied.add(target)
      sequence += 1
      added.push({
        id: `${Date.now()}-${sequence}`,
        file,
        name,
        size: file.size,
        target,
        status: 'waiting',
        priority: 'normal',
        loaded: 0,
        speed: 0,
        error: '',
        force: false,
        planned: false,
        hash: '',
      })
    }
    set({ items: [...items, ...added] })
    enqueue(added.map((item) => item.id))
    const duplicated = files.length - added.length
    if (duplicated > 0) {
      message.info($gettext('%{count} file(s) already in the queue', { count: duplicated }))
    }
  },
  start: (ids) => {
    const targets = pick(ids)
      .filter((item) => STARTABLE.has(item.status))
      .map((item) => item.id)
    if (!targets.length) return
    targets.forEach((id) => failed.delete(id))
    patch(targets, ({ status, planned }) => ({
      status: 'waiting',
      error: '',
      // 失败可能已留下半截文件，重试时重新检查
      planned: planned && status !== 'error' && status !== 'skipped',
    }))
    enqueue(targets)
  },
  pause: (ids) => {
    const targets = pick(ids)
      .filter((item) => item.status === 'waiting' || item.status === 'uploading')
      .map((item) => item.id)
    patch(targets, ({ hash, loaded }) => ({ status: 'paused', loaded: hash ? loaded : 0 }))
    for (const id of targets) {
      tasks.get(id)?.abort()
      progress.delete(id)
    }
  },
  remove: (ids) => {
    const removing = pick(ids)
    for (const { id, hash, status, target } of removing) {
      tasks.get(id)?.abort()
      failed.delete(id)
      if (hash && status !== 'done') {
        api
          .chunkCancel({ path: dirname(target), file_name: getFilename(target), file_hash: hash })
          .catch(() => {})
      }
    }
    const removed = new Set(removing.map((item) => item.id))
    set(({ items }) => ({ items: items.filter((item) => !removed.has(item.id)) }))
    finishRound()
  },
  setPriority: (ids, priority) =>
    patch(
      pick(ids).map((item) => item.id),
      () => ({ priority }),
    ),
  clearFinished: () =>
    get().remove(
      get()
        .items.filter((item) => FINISHED.has(item.status))
        .map((item) => item.id),
    ),
  resolveConflicts: (resolved) => {
    set({ conflictItems: [] })
    answerConflicts?.(resolved)
    answerConflicts = undefined
  },
  setConflictPolicy: (conflictPolicy) => set({ conflictPolicy }),
}))

/** 各状态的数量与总速度 */
export function selectUploadStats({ items }: Pick<UploadState, 'items'>) {
  const stats = {
    total: items.length,
    waiting: 0,
    uploading: 0,
    paused: 0,
    done: 0,
    error: 0,
    skipped: 0,
    speed: 0,
  }
  for (const { status, speed } of items) {
    stats[status] += 1
    stats.speed += speed
  }
  return stats
}

/** 传输中与排队的数量 */
export const selectUploadActiveCount = ({ items }: Pick<UploadState, 'items'>) =>
  items.filter(({ status }) => status === 'uploading' || status === 'waiting').length

/** 上传失败的数量 */
export const selectUploadFailedCount = ({ items }: Pick<UploadState, 'items'>) =>
  items.filter(({ status }) => status === 'error').length

function pick(ids?: string[]) {
  const { items } = useUploadStore.getState()
  if (!ids) return items
  const targets = new Set(ids)
  return items.filter((item) => targets.has(item.id))
}

function patch(ids: string[], change: (item: UploadItem) => Partial<UploadItem>) {
  const targets = new Set(ids)
  useUploadStore.setState(({ items }) => ({
    items: items.map((item) => (targets.has(item.id) ? { ...item, ...change(item) } : item)),
  }))
}

function tick() {
  patch([...progress.keys()], ({ id, loaded: previous, speed }) => {
    const loaded = progress.get(id)!
    const instant = Math.max(0, loaded - previous) * (1000 / TICK_MS)
    return { loaded, speed: Math.round(speed ? speed * 0.6 + instant * 0.4 : instant) }
  })
}

let refreshedAt = 0
let refreshTimer: ReturnType<typeof setTimeout> | undefined

// 连续完成时列表最多每秒刷新一次
function refreshFiles() {
  refreshTimer ??= setTimeout(
    () => {
      refreshTimer = undefined
      refreshedAt = Date.now()
      // 正在预览的内容不重新载入
      void queryClient.invalidateQueries({
        queryKey: ['file'],
        predicate: ({ queryKey }) => queryKey[1] !== 'content',
      })
    },
    Math.max(0, refreshedAt + REFRESH_MS - Date.now()),
  )
}

async function run({ id, file, target, force, hash }: UploadItem) {
  const controller = new AbortController()
  const { signal } = controller
  tasks.set(id, controller)
  patch([id], ({ loaded }) => ({ status: 'uploading', error: '', loaded: hash ? loaded : 0 }))
  ticker ??= setInterval(tick, TICK_MS)

  const onProgress = (loaded: number) => {
    if (!signal.aborted) progress.set(id, loaded)
  }
  try {
    if (isChunked(file)) {
      const identifier = hash || (await fileIdentifier(file))
      patch([id], () => ({ hash: identifier }))
      await uploadChunked({ file, target, force }, identifier, {
        signal,
        onProgress,
        onResume: (loaded) => patch([id], () => ({ loaded })),
      })
    } else {
      await uploadWhole({ file, target, force }, { signal, onProgress })
    }
    patch([id], ({ size }) => ({ status: 'done', loaded: size }))
    done += 1
    refreshFiles()
  } catch (error) {
    // 暂停和移除引起的中止，状态已由操作方设置
    if (!signal.aborted) {
      controller.abort()
      patch([id], () => ({
        status: 'error',
        error: error instanceof Error ? error.message : String(error),
      }))
      failed.add(id)
    }
  } finally {
    tasks.delete(id)
    progress.delete(id)
    patch([id], () => ({ speed: 0 }))
    if (!tasks.size) {
      clearInterval(ticker)
      ticker = undefined
    }
    schedule()
    finishRound()
  }
}

function enqueue(ids: string[]) {
  // 全部跳过时没有传输来触发 finishRound
  planning = planning
    .then(() => plan(ids))
    .then(schedule)
    .then(finishRound)
}

// 按优先级填满并发数，同优先级先进先出
function schedule() {
  const queue = pick()
    .filter((item) => item.status === 'waiting' && item.planned && !tasks.has(item.id))
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority])
  queue.slice(0, Math.max(0, FILE_CONCURRENCY - tasks.size)).forEach((item) => void run(item))
}

function finishRound() {
  const { waiting, uploading, paused } = selectUploadStats(useUploadStore.getState())
  if (waiting || uploading || paused || tasks.size) return
  if (failed.size) {
    message.warning($gettext('%{count} file(s) failed to upload', { count: failed.size }))
  } else if (done) {
    message.success($gettext('Upload completed'))
  }
  done = 0
  failed.clear()
}

// 检查失败按不存在处理，上传时由后端报错
const checkExist = (paths: string[]): Promise<boolean[]> => api.exist(paths).catch(() => [])

const resolveConflict = (
  target: string,
  action: ConflictAction,
  newName: string,
): Partial<UploadItem> => {
  if (action === 'skip') return { status: 'skipped' }
  if (action === 'rename') return { target: joinPath(dirname(target), newName) }
  return { force: true }
}

// 检查同名文件并按策略处理，询问期间不冲突的先开始
async function plan(ids: string[]) {
  const unplanned = pick(ids).filter((item) => !item.planned)
  if (!unplanned.length) return

  const exists = await checkExist(unplanned.map((item) => item.target))
  const conflicts = unplanned.filter((_, index) => exists[index])
  patch(
    unplanned.filter((_, index) => !exists[index]).map((item) => item.id),
    () => ({ planned: true }),
  )
  if (!conflicts.length) return
  schedule()

  const { conflictPolicy: policy } = useUploadStore.getState()
  const names =
    policy === 'ask' || policy === 'rename'
      ? await uniqueNames(
          conflicts.map((item) => item.target),
          pick().map((item) => item.target),
          checkExist,
        )
      : []
  const conflictItems = conflicts.map(({ id, name, target }, index) => ({
    id,
    name,
    target,
    newName: names[index] ?? '',
    action: policy === 'ask' ? ('rename' as const) : policy,
  }))

  let resolved: ConflictItem[] | null = conflictItems
  if (policy === 'ask') {
    useUploadStore.setState({ conflictItems })
    resolved = await new Promise((resolve) => {
      answerConflicts = resolve
    })
  }
  resolved ??= conflictItems.map((item) => ({ ...item, action: 'skip' as const }))
  for (const { id, action, newName } of resolved) {
    patch([id], ({ target }) => ({ planned: true, ...resolveConflict(target, action, newName) }))
  }
}

const confirmLeave = (event: BeforeUnloadEvent) => event.preventDefault()

// 有未完成的上传时，离开页面前提示
useUploadStore.subscribe((state) => {
  if (selectUploadActiveCount(state)) window.addEventListener('beforeunload', confirmLeave)
  else window.removeEventListener('beforeunload', confirmLeave)
})
