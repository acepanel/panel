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

// 尺寸随视口钳位，避免旋转或缩放后超出视口
const { width: viewportWidth, height: viewportHeight } = useWindowSize()
const defaultWidth = computed(() => Math.min(1400, viewportWidth.value * 0.9))
const defaultHeight = computed(() => Math.min(900, viewportHeight.value * 0.85))
const minWidth = computed(() => Math.min(600, defaultWidth.value))
const minHeight = computed(() => Math.min(400, defaultHeight.value))

const initialPath = computed(() => {
  if (!filePath.value) return '/'
  const parts = filePath.value.split('/')
  parts.pop()
  return parts.join('/') || '/'
})

function handleBeforeClose(): Promise<boolean> {
  return confirmUnsaved(
    editorStore.tabs.map((t) => t.path),
    $gettext('You have unsaved changes. Do you want to save them before closing?'),
  )
}

function loadFile(path: string) {
  if (!path) return
  openInEditor(path)
}

watch(show, (newShow) => {
  if (newShow && filePath.value) {
    editorStore.closeAllTabs()
    editorStore.setRootPath(initialPath.value)
    loadFile(filePath.value)
  }
})

watch(filePath, (newPath) => {
  if (show.value && newPath) {
    loadFile(newPath)
  }
})

// 列表重新可见时刷新，同步保存后的大小和修改时间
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
    :minimize-on-overlay="false"
  >
    <FileEditorView :initial-path="initialPath" :active="!minimized" />
  </DraggableWindow>
</template>
