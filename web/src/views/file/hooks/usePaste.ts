import { create } from 'zustand'

import file from '@/api/panel/file'
import { useEditorStore, useFileStore, type ConflictItem } from '@/stores'
import { message } from '@/utils/feedback'
import { dirname, joinPath, uniqueNames } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import { refreshFiles } from '../fileOps'

interface PasteItem {
  name: string
  source: string
  target: string
  /** 目标已存在，提交时表示覆盖 */
  force: boolean
}

interface PasteState {
  pasting: boolean
  /** 等待用户选择处理方式的同名文件 */
  conflicts: ConflictItem[]
  resolveConflicts: (resolved: ConflictItem[] | null) => void
}

const noConflicts: ConflictItem[] = []

// 各入口共享，任一入口粘贴进行中时其它入口不再触发
const usePasteStore = create<PasteState>(() => ({
  pasting: false,
  conflicts: noConflicts,
  resolveConflicts: () => {},
}))

export function usePaste() {
  const pasting = usePasteStore((state) => state.pasting)
  return { pasting, handlePaste }
}

/** 传给 ConflictModal 的属性，只由列表渲染一份 */
export function usePasteConflicts() {
  const items = usePasteStore((state) => state.conflicts)
  const onResolve = usePasteStore((state) => state.resolveConflicts)
  return { items, onResolve }
}

async function handlePaste(targetPath: string): Promise<void> {
  if (usePasteStore.getState().pasting) return
  const { marked, markedType } = useFileStore.getState().clipboard
  if (marked.length === 0) {
    message.error($gettext('Please mark the files/folders to copy or move first'))
    return
  }

  usePasteStore.setState({ pasting: true })
  try {
    const items = await settleTargets(
      marked
        .map(({ name, source }) => ({
          name,
          source,
          target: joinPath(targetPath, name),
          force: false,
        }))
        // 剪切后粘回原处的不必移动
        .filter(({ source, target }) => markedType === 'copy' || source !== target),
    )
    if (items) await executePaste(items, markedType)
    else message.info($gettext('Canceled'))
  } finally {
    usePasteStore.setState({ pasting: false })
  }
}

// 改名后仍冲突的是新的一项，不沿用上次的选择
const idOf = ({ source, target }: PasteItem) => `${source}\n${target}`

/** 定下每一项的目标路径，去掉跳过的，取消时返回 null */
async function settleTargets(items: PasteItem[]): Promise<PasteItem[] | null> {
  if (items.length === 0) return items
  const exists: boolean[] = await file.exist(items.map(({ target }) => target))
  const taken = items.filter((_, index) => exists[index])
  if (taken.length === 0) return items

  const names = await uniqueNames(
    taken.map(({ target }) => target),
    items.map(({ target }) => target),
    file.exist,
  )
  const conflicts = taken.map((item, index) => ({
    id: idOf(item),
    name: item.name,
    target: item.target,
    newName: names[index]!,
    action: 'rename' as const,
  }))
  // 复制到原目录的直接编号，其余逐个询问
  const resolved = await askConflicts(
    conflicts.filter((_, index) => taken[index]!.source !== taken[index]!.target),
  )
  if (!resolved) return null

  const choices = new Map([...conflicts, ...resolved].map((choice) => [choice.id, choice]))
  const next = items.flatMap((item): PasteItem[] => {
    const choice = choices.get(idOf(item))
    if (!choice) return [item]
    if (choice.action === 'skip') return []
    if (choice.action === 'overwrite') return [{ ...item, force: true }]
    const { newName } = choice
    return [{ ...item, name: newName, target: joinPath(dirname(item.target), newName) }]
  })

  // 手填的新名称可能仍被占用
  const renamed = await settleTargets(next.filter(({ force }) => !force))
  if (!renamed) return null
  const settled = new Map(renamed.map((item) => [item.source, item]))
  return next.flatMap((item) => (item.force ? item : (settled.get(item.source) ?? [])))
}

async function askConflicts(items: ConflictItem[]): Promise<ConflictItem[] | null> {
  if (items.length === 0) return items
  const resolved = await new Promise<ConflictItem[] | null>((resolve) => {
    usePasteStore.setState({ conflicts: items, resolveConflicts: resolve })
  })
  usePasteStore.setState({ conflicts: noConflicts })
  return resolved
}

async function executePaste(items: PasteItem[], type: 'copy' | 'move') {
  if (items.length > 0) {
    if (type === 'copy') {
      await file.copy(items)
    } else {
      await file.move(items)
      items.forEach(({ source, target }) => useEditorStore.getState().movePath(source, target))
    }
    void refreshFiles()
    message.success(
      type === 'copy' ? $gettext('Copied successfully') : $gettext('Moved successfully'),
    )
  }
  useFileStore.getState().clearClipboard()
}
