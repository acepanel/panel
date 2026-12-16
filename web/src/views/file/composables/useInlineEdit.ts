import { useGettext } from 'vue3-gettext'

import file from '@/api/panel/file'
import { useConfirm } from '@/components/system/composables/useConfirm'
import { checkName, dirname, joinPath } from '@/utils/file'
import { useFileOps } from '@/views/file/composables/useFileOps'

// 文件列表的内联新建与重命名，path 只用于新建
export function useInlineEdit(path: Ref<string>) {
  const { $gettext } = useGettext()
  const { movePath } = useFileOps()
  const { confirmAction } = useConfirm()

  const inlineRenameItem = ref<any>(null)
  const inlineRenameName = ref('')
  const inlineRenameInputRef = ref<HTMLInputElement | null>(null)

  const inlineCreateActive = ref(false)
  const inlineCreateIsDir = ref(false)
  const inlineCreateName = ref('')
  const inlineCreateInputRef = ref<HTMLInputElement | null>(null)

  // 提交中忽略失焦，输入框只读而非禁用以保留焦点
  const inlineSubmitting = ref(false)

  const setInlineRenameRef = (el: any) => {
    if (el) {
      inlineRenameInputRef.value = el
    }
  }

  const setInlineCreateRef = (el: any) => {
    if (el) {
      inlineCreateInputRef.value = el
    }
  }

  const startInlineCreate = (isDir: boolean) => {
    cancelInlineRename()

    inlineCreateActive.value = true
    inlineCreateIsDir.value = isDir
    inlineCreateName.value = ''

    nextTick(() => {
      if (inlineCreateInputRef.value) {
        inlineCreateInputRef.value.focus()
      }
    })
  }

  const cancelInlineCreate = () => {
    inlineCreateActive.value = false
    inlineCreateIsDir.value = false
    inlineCreateName.value = ''
  }

  const submitInlineCreate = () => {
    if (!inlineCreateActive.value || inlineSubmitting.value) return

    const name = inlineCreateName.value.trim()

    if (!name) {
      cancelInlineCreate()
      return
    }

    if (!checkName(name)) {
      window.$message.error($gettext('Invalid name'))
      return
    }

    const fullPath = joinPath(path.value, name)

    inlineSubmitting.value = true
    useRequest(file.create(fullPath, inlineCreateIsDir.value))
      .onSuccess(() => {
        window.$bus.emit('file:refresh')
        window.$message.success($gettext('Created successfully'))
      })
      .onComplete(() => {
        inlineSubmitting.value = false
        cancelInlineCreate()
      })
  }

  const handleInlineCreateKeydown = (event: KeyboardEvent) => {
    if (inlineSubmitting.value) return
    if (event.key === 'Enter') {
      event.preventDefault()
      submitInlineCreate()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      cancelInlineCreate()
    }
  }

  const startInlineRename = (item: any) => {
    inlineRenameItem.value = item
    inlineRenameName.value = item.name
    nextTick(() => {
      if (inlineRenameInputRef.value) {
        inlineRenameInputRef.value.focus()
        const dotIndex = inlineRenameName.value.lastIndexOf('.')
        if (dotIndex > 0 && !item.dir) {
          inlineRenameInputRef.value.setSelectionRange(0, dotIndex)
        } else {
          inlineRenameInputRef.value.select()
        }
      }
    })
  }

  const cancelInlineRename = () => {
    inlineRenameItem.value = null
    inlineRenameName.value = ''
  }

  const submitInlineRename = async () => {
    if (!inlineRenameItem.value || inlineSubmitting.value) return

    const item = inlineRenameItem.value
    const sourceName = item.name
    const targetName = inlineRenameName.value.trim()

    if (sourceName === targetName) {
      cancelInlineRename()
      return
    }

    if (!checkName(targetName)) {
      window.$message.error($gettext('Invalid name'))
      return
    }

    // 搜索结果可能在子目录，不能用列表当前目录拼路径
    const source = item.full
    const target = joinPath(dirname(source), targetName)

    const rename = async (force: boolean) => {
      if (await movePath(source, target, force)) {
        window.$message.success(
          $gettext('Renamed %{ source } to %{ target } successfully', {
            source: sourceName,
            target: targetName,
          }),
        )
      }
      cancelInlineRename()
    }

    inlineSubmitting.value = true
    try {
      const [exists] = await file.exist([target])
      // 取消覆盖时保持编辑状态，供用户改名
      if (exists) {
        await confirmAction({
          title: $gettext('Warning'),
          content: $gettext('There are items with the same name. Do you want to overwrite?'),
          positiveText: $gettext('Overwrite'),
          negativeText: $gettext('Cancel'),
          onConfirm: () => rename(true),
        })
      } else {
        await rename(false)
      }
    } catch {
      // 失败时保持编辑状态
    } finally {
      inlineSubmitting.value = false
    }
  }

  const handleInlineRenameKeydown = (event: KeyboardEvent) => {
    if (inlineSubmitting.value) return
    if (event.key === 'Enter') {
      event.preventDefault()
      submitInlineRename()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      cancelInlineRename()
    }
  }

  return {
    inlineSubmitting,
    inlineCreateActive,
    inlineCreateIsDir,
    inlineCreateName,
    setInlineCreateRef,
    startInlineCreate,
    submitInlineCreate,
    handleInlineCreateKeydown,
    inlineRenameItem,
    inlineRenameName,
    setInlineRenameRef,
    startInlineRename,
    submitInlineRename,
    handleInlineRenameKeydown,
  }
}
