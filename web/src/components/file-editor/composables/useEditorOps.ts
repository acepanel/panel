import { NButton, NFlex } from 'naive-ui'
import { h } from 'vue'
import { useGettext } from 'vue3-gettext'

import file from '@/api/panel/file'
import AppButton from '@/components/system/AppButton.vue'
import { useEditorStore } from '@/stores'
import { decodeBase64 } from '@/utils'

// 编辑器文件加载/保存的统一入口
// 组件不再各自拼请求，加载状态、行分隔符规范化、保存标记在此收敛
// 请求失败的错误弹窗由全局拦截器负责，调用方按返回值决定后续提示
export function useEditorOps() {
  const { $gettext } = useGettext()
  const editorStore = useEditorStore()

  // 从磁盘加载文件内容到已存在的标签页
  async function loadTab(path: string, encoding?: string): Promise<boolean> {
    editorStore.setLoading(path, true)
    try {
      const tab = editorStore.tabs.find((t) => t.path === path)
      const data = await file.content(path, encoding ?? tab?.encoding ?? 'auto')
      editorStore.reloadFile(path, decodeBase64(data.content), data.encoding)
      return true
    } catch {
      return false
    } finally {
      editorStore.setLoading(path, false)
    }
  }

  // 打开文件到编辑器：已打开则切换，否则新建标签页并加载，加载失败关闭标签页
  async function openInEditor(path: string): Promise<void> {
    if (editorStore.tabs.some((t) => t.path === path)) {
      editorStore.switchTab(path)
      return
    }
    editorStore.openFile(path, '')
    if (!(await loadTab(path, 'auto'))) {
      editorStore.closeTab(path)
    }
  }

  // 保存标签页（内容按状态栏显示的行分隔符规范化，由后端转成标签页编码）
  async function saveTab(path: string): Promise<boolean> {
    try {
      const tab = editorStore.tabs.find((t) => t.path === path)
      await file.save(path, editorStore.contentForSave(path), tab?.encoding)
      editorStore.markSaved(path)
      return true
    } catch {
      return false
    }
  }

  // 批量保存，返回失败的路径列表
  async function saveTabs(paths: string[]): Promise<string[]> {
    const failed: string[] = []
    for (const path of paths) {
      if (!(await saveTab(path))) {
        failed.push(path)
      }
    }
    return failed
  }

  // 关闭标签页前确认其中未保存的修改，返回 true 表示可以关闭（没有修改、放弃修改或全部保存成功）
  function confirmUnsaved(paths: string[], content: string): Promise<boolean> {
    const dirty = editorStore.unsavedTabs.filter((t) => paths.includes(t.path)).map((t) => t.path)
    if (dirty.length === 0) return Promise.resolve(true)

    return new Promise((resolve) => {
      // 保存期间不能返回或放弃，也不能按 Esc 关掉，否则保存成功后仍会关掉用户选择保留的标签页
      const saving = ref(false)
      const d = window.$dialog.warning({
        title: $gettext('Unsaved Changes'),
        content,
        closable: false,
        maskClosable: false,
        // 按 Esc 关闭不经过按钮，按返回处理
        onAfterLeave: () => resolve(false),
        action: () =>
          h(NFlex, { justify: 'end' }, () => [
            h(
              NButton,
              {
                disabled: saving.value,
                onClick: () => {
                  resolve(false)
                  d.destroy()
                },
              },
              () => $gettext('Go Back'),
            ),
            h(
              NButton,
              {
                type: 'warning',
                disabled: saving.value,
                onClick: () => {
                  resolve(true)
                  d.destroy()
                },
              },
              () => $gettext('Discard'),
            ),
            h(
              AppButton,
              {
                type: 'primary',
                onClick: async () => {
                  saving.value = true
                  d.closeOnEsc = false
                  const failed = await saveTabs(dirty)
                  if (failed.length === 0) {
                    window.$message.success(
                      dirty.length === 1
                        ? $gettext('Saved successfully')
                        : $gettext('All files saved successfully'),
                    )
                  } else {
                    const files = failed.map((f) => f.split('/').pop()).join(', ')
                    window.$message.error($gettext('Failed to save files: %{ files }', { files }))
                  }
                  resolve(failed.length === 0)
                  d.destroy()
                },
              },
              () => $gettext('Save'),
            ),
          ]),
      })
    })
  }

  return { loadTab, openInEditor, saveTab, saveTabs, confirmUnsaved }
}
