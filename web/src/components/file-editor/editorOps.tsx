import file from '@/api/panel/file'
import { editorModels, selectUnsavedPaths, useEditorStore } from '@/stores'
import { decodeBase64 } from '@/utils/common'
import { confirmDiscard } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { getFilename } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

const findTab = (path: string) => useEditorStore.getState().tabs.find((tab) => tab.path === path)

/** 从磁盘载入已打开的标签，不传编码则沿用上次载入或保存时的 */
export async function loadTab(path: string, encoding?: string): Promise<boolean> {
  const { setLoading, reloadFile } = useEditorStore.getState()
  setLoading(path, true)
  try {
    const data = await file.content(path, encoding ?? findTab(path)!.originalEncoding)
    reloadFile(path, decodeBase64(data.content), data.encoding)
    return true
  } catch {
    return false
  } finally {
    setLoading(path, false)
  }
}

/** 已打开则切换，载入失败时关闭新标签并返回 false */
export async function openInEditor(path: string): Promise<boolean> {
  const { openFile, closeTab } = useEditorStore.getState()
  const opened = !!findTab(path)
  openFile(path)
  if (opened || (await loadTab(path, 'auto'))) return true
  closeTab(path)
  return false
}

/** 按标签的换行符提交，由后端转为标签的编码 */
export async function saveTab(path: string): Promise<boolean> {
  const { lineEnding, encoding, originalContent } = findTab(path)!
  const content = editorModels.get(path)?.getValue().replace(/\r\n?/g, '\n') ?? originalContent
  try {
    await file.save(
      path,
      lineEnding === 'CRLF' ? content.replaceAll('\n', '\r\n') : content,
      encoding,
    )
    useEditorStore.getState().markSaved(path, content)
    return true
  } catch {
    return false
  }
}

/** 逐个保存，返回失败的路径 */
export async function saveTabs(paths: string[]): Promise<string[]> {
  const failed: string[] = []
  for (const path of paths) {
    if (!(await saveTab(path))) failed.push(path)
  }
  return failed
}

/** 询问未保存的修改，不传 paths 时检查全部，返回 true 可以关闭 */
export async function confirmUnsaved(
  paths?: string[],
  question = $gettext('You have unsaved changes. Do you want to save them before closing?'),
): Promise<boolean> {
  const unsaved = selectUnsavedPaths(useEditorStore.getState())
  const dirty = paths ? unsaved.filter((path) => paths.includes(path)) : unsaved
  if (dirty.length === 0) return true

  const onSave = async () => {
    const failed = await saveTabs(dirty)
    if (failed.length > 0) {
      const files = failed.map(getFilename).join(', ')
      message.error($gettext('Failed to save files: %{ files }', { files }))
      return false
    }
    message.success(
      dirty.length === 1
        ? $gettext('Saved successfully')
        : $gettext('All files saved successfully'),
    )
    return true
  }
  const content = (
    <>
      {question}
      <ul className="mt-2 max-h-50 list-disc overflow-y-auto ps-5">
        {dirty.map((path) => (
          <li key={path} className="break-all">
            {getFilename(path)}
          </li>
        ))}
      </ul>
    </>
  )
  return (await confirmDiscard({ content, onSave })) !== 'cancel'
}
