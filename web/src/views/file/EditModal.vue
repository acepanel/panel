<script setup lang="ts">
import { useGettext } from 'vue3-gettext'

import { useEditorOps } from '@/components/file-editor/composables/useEditorOps'
import { useEditorStore } from '@/stores'

const { $gettext } = useGettext()
const editorStore = useEditorStore()
const { openInEditor, confirmUnsaved } = useEditorOps()

const show = defineModel<boolean>('show', { type: Boolean, required: true })
const minimized = defineModel<boolean>('minimized', { type: Boolean, default: false })
const filePath = defineModel<string>('file', { type: String, required: true })

// 窗口尺寸随视口重新钳位，旋转屏幕或缩放后再打开不会超出视口
const { width: viewportWidth, height: viewportHeight } = useWindowSize()
const defaultWidth = computed(() => Math.min(1400, viewportWidth.value * 0.9))
const defaultHeight = computed(() => Math.min(900, viewportHeight.value * 0.85))
const minWidth = computed(() => Math.min(600, defaultWidth.value))
const minHeight = computed(() => Math.min(400, defaultHeight.value))

// 获取文件所在目录作为初始路径
const initialPath = computed(() => {
  if (!filePath.value) return '/'
  const parts = filePath.value.split('/')
  parts.pop()
  return parts.join('/') || '/'
})

// 关闭前确认未保存的修改
function handleBeforeClose(): Promise<boolean> {
  return confirmUnsaved(
    editorStore.tabs.map((t) => t.path),
    $gettext('You have unsaved changes. Do you want to save them before closing?'),
  )
}

// 加载文件（已打开则切换，加载失败自动关闭标签页）
function loadFile(path: string) {
  if (!path) return
  openInEditor(path)
}

// 打开时自动加载文件
watch(show, (newShow) => {
  if (newShow && filePath.value) {
    // 清空之前的标签页
    editorStore.closeAllTabs()
    // 设置根目录
    editorStore.setRootPath(initialPath.value)
    // 加载文件
    loadFile(filePath.value)
  }
})

// 监听文件路径变化（编辑器已打开时双击新文件）
watch(filePath, (newPath) => {
  if (show.value && newPath) {
    loadFile(newPath)
  }
})

// 关闭或最小化后列表重新可见，刷新以同步保存后的大小和修改时间
watch(
  () => show.value && !minimized.value,
  (covering) => {
    if (!covering) window.$bus.emit('file:refresh')
  },
)
</script>

<template>
  <DraggableWindow
    v-model:show="show"
    v-model:minimized="minimized"
    :title="$gettext('File Editor')"
    :default-width="defaultWidth"
    :default-height="defaultHeight"
    :min-width="minWidth"
    :min-height="minHeight"
    :before-close="handleBeforeClose"
    :close-on-overlay="false"
  >
    <FileEditorView ref="editorRef" :initial-path="initialPath" :active="!minimized" />
  </DraggableWindow>
</template>
