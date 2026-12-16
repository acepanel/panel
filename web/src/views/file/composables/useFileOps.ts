import { useGettext } from 'vue3-gettext'

import file from '@/api/panel/file'
import { useEditorStore, useFileStore } from '@/stores'
import { lastDirectory } from '@/utils/file'

// 文件操作入口，统一处理成功后的标签页同步与列表刷新
export function useFileOps() {
  const { $gettext } = useGettext()
  const fileStore = useFileStore()
  const editorStore = useEditorStore()

  // allSettled 保证部分失败时也刷新列表
  async function deletePaths(paths: string[]): Promise<void> {
    const results = await Promise.allSettled(paths.map((p) => file.delete(p)))
    const deleted = paths.filter((_, i) => results[i]!.status === 'fulfilled')

    deleted.forEach((p) => editorStore.closePath(p))
    const deletedSet = new Set(deleted)
    fileStore.selected[fileStore.activeTabId] = fileStore.activeSelected.filter(
      (p) => !deletedSet.has(p),
    )

    window.$bus.emit('file:refresh')
    if (deleted.length === paths.length) {
      window.$message.success($gettext('Deleted successfully'))
    }
  }

  async function movePath(source: string, target: string, force: boolean): Promise<boolean> {
    try {
      await file.move([{ source, target, force }])
    } catch {
      return false
    }
    editorStore.movePath(source, target)
    window.$bus.emit('file:refresh')
    return true
  }

  function markClipboard(paths: string[], type: 'copy' | 'move') {
    fileStore.setClipboard(
      paths.map((p) => ({ name: lastDirectory(p), source: p, force: false })),
      type,
    )
    fileStore.selected[fileStore.activeTabId] = []
    window.$message.success(
      $gettext('Marked successfully, please navigate to the destination path to paste'),
    )
  }

  async function toggleFavorite(path: string) {
    const added = await fileStore.toggleFavorite(path)
    window.$message.success(
      added ? $gettext('Added to favorites') : $gettext('Removed from favorites'),
    )
  }

  return { deletePaths, movePath, markClipboard, toggleFavorite }
}
