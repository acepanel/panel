import file from '@/api/panel/file'
import { selectActiveSelected, useEditorStore, useFileStore } from '@/stores'
import { message } from '@/utils/feedback'
import { getFilename } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

/** 目录列表、标签页、权限等文件数据 */
export const refreshFiles = () => queryClient.invalidateQueries({ queryKey: ['file'] })

/** 逐个删除，部分失败时也刷新列表 */
export async function deletePaths(paths: string[]): Promise<void> {
  const results = await Promise.allSettled(paths.map((path) => file.delete(path)))
  const deleted = paths.filter((_, index) => results[index]!.status === 'fulfilled')

  deleted.forEach((path) => useEditorStore.getState().closePath(path))
  const state = useFileStore.getState()
  state.setSelected(
    state.activeTabId,
    selectActiveSelected(state).filter((path) => !deleted.includes(path)),
  )

  void refreshFiles()
  if (deleted.length === paths.length) message.success($gettext('Deleted successfully'))
}

/** 列表刷新后才完成，返回是否成功 */
export async function movePath(source: string, target: string, force: boolean): Promise<boolean> {
  try {
    await file.move([{ source, target, force }])
  } catch {
    return false
  }
  useEditorStore.getState().movePath(source, target)
  await refreshFiles()
  return true
}

export function markClipboard(paths: string[], type: 'copy' | 'move') {
  const { activeTabId, setClipboard, setSelected } = useFileStore.getState()
  setClipboard(
    paths.map((path) => ({ name: getFilename(path), source: path })),
    type,
  )
  setSelected(activeTabId, [])
  message.success($gettext('Marked successfully, please navigate to the destination path to paste'))
}

export async function toggleFavorite(path: string): Promise<void> {
  const added = await useFileStore.getState().toggleFavorite(path)
  message.success(added ? $gettext('Added to favorites') : $gettext('Removed from favorites'))
}
