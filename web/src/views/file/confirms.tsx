import tamper from '@/api/panel/tamper'
import { confirmAction, confirmDelete } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

import { deletePaths, refreshFiles } from './fileOps'
import type { FileInfo } from './types'

const immutableNotice = ({ name }: FileInfo) =>
  $gettext(
    '%{ name } has immutable attribute. The panel will temporarily remove the immutable attribute, perform the operation, and then restore the immutable attribute. Do you want to continue?',
    { name },
  )

/** 重命名不可变的文件前询问，返回是否继续 */
export async function confirmRename(item: FileInfo): Promise<boolean> {
  if (!item.immutable) return true
  return confirmAction({
    title: $gettext('Rename'),
    content: immutableNotice(item),
    okText: $gettext('Continue'),
  })
}

export function confirmDeleteFiles(targets: FileInfo[]) {
  const [first, ...others] = targets
  if (!first) return
  if (others.length > 0 && targets.some(({ immutable }) => immutable)) {
    message.warning($gettext('Some files are immutable and cannot be deleted'))
    return
  }
  return confirmDelete({
    content: (
      <>
        <div className="wrap-anywhere">
          {others.length > 0
            ? $gettext('Are you sure you want to delete %{count} items?', { count: targets.length })
            : $gettext('Are you sure you want to delete %{ name }?', { name: first.name })}
        </div>
        <div className="mt-1 wrap-anywhere text-text-secondary">
          {$gettext('Deleted files cannot be recovered.')}
          {first.immutable && <div>{immutableNotice(first)}</div>}
        </div>
      </>
    ),
    onConfirm: () => deletePaths(targets.map(({ full }) => full)),
  })
}

/** 添加或移除防篡改保护 */
export function confirmProtect({ name, full }: FileInfo, protect: boolean) {
  const action = protect ? $gettext('Add Protection') : $gettext('Remove Protection')
  return confirmAction({
    title: action,
    content: protect
      ? $gettext('Add tamper protection for %{ name }?', { name })
      : $gettext(
          'Remove tamper protection for %{ name }? The matching rule or exclusions will be adjusted accordingly.',
          { name },
        ),
    okText: action,
    onConfirm: async () => {
      await tamper.protect(full, protect)
      void refreshFiles()
      message.success($gettext('Operation successful'))
    },
  })
}
