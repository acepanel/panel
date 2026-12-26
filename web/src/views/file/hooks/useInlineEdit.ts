import { useState } from 'react'

import file from '@/api/panel/file'
import { confirmAction } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { checkName, dirname, joinPath } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import { movePath, refreshFiles } from '../fileOps'
import type { FileInfo } from '../types'

/** 列表内的新建与重命名，path 是新建所在的目录 */
export function useInlineEdit(path: string) {
  const [creating, setCreating] = useState<'file' | 'folder'>()
  /** 正在重命名的路径 */
  const [renaming, setRenaming] = useState<string>()
  // 提交期间忽略失焦与按键
  const [submitting, setSubmitting] = useState(false)

  const startCreate = (dir: boolean) => {
    setRenaming(undefined)
    setCreating(dir ? 'folder' : 'file')
  }

  const submitCreate = async (input: string) => {
    if (submitting) return
    const name = input.trim()
    if (!name) {
      setCreating(undefined)
      return
    }
    if (!checkName(name)) {
      message.error($gettext('Invalid name'))
      return
    }

    // 失败时保持编辑状态
    setSubmitting(true)
    try {
      await file.create(joinPath(path, name), creating === 'folder')
      setCreating(undefined)
      void refreshFiles()
      message.success($gettext('Created successfully'))
    } finally {
      setSubmitting(false)
    }
  }

  const submitRename = async (item: FileInfo, input: string) => {
    if (submitting) return
    const name = input.trim()
    if (name === item.name) {
      setRenaming(undefined)
      return
    }
    if (!checkName(name)) {
      message.error($gettext('Invalid name'))
      return
    }

    // 搜索结果可能在子目录，不能用当前目录拼路径
    const target = joinPath(dirname(item.full), name)
    // 失败时保持编辑状态
    const rename = async (force: boolean) => {
      if (!(await movePath(item.full, target, force))) return
      setRenaming(undefined)
      message.success(
        $gettext('Renamed %{ source } to %{ target } successfully', {
          source: item.name,
          target: name,
        }),
      )
    }

    setSubmitting(true)
    try {
      const [exists] = await file.exist([target])
      if (exists) {
        await confirmAction({
          title: $gettext('Warning'),
          content: $gettext('There are items with the same name. Do you want to overwrite?'),
          okText: $gettext('Overwrite'),
          onConfirm: () => rename(true),
        })
      } else {
        await rename(false)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return {
    creating,
    renaming,
    submitting,
    startCreate,
    startRename: setRenaming,
    submitCreate,
    submitRename,
    cancelCreate: () => setCreating(undefined),
    cancelRename: () => setRenaming(undefined),
  }
}
