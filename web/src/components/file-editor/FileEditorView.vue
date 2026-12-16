<script setup lang="ts">
import { useGettext } from 'vue3-gettext'

import { useFormLayout } from '@/components/system/composables/useFormLayout'
import { useEditorStore, useThemeStore } from '@/stores'

import EditorPane from './EditorPane.vue'
import EditorToolbar from './EditorToolbar.vue'
import FileTree from './FileTree.vue'

const { $gettext } = useGettext()
const editorStore = useEditorStore()
const themeStore = useThemeStore()
const formLayout = useFormLayout(140)

const props = defineProps<{
  initialPath?: string
  // 为 false 时禁用全局快捷键
  active?: boolean
}>()

// 手机上默认折叠，避免挤占编辑区
const siderCollapsed = ref(themeStore.isMobile)
const siderWidth = ref(250)
watch(
  () => themeStore.isMobile,
  (mobile) => {
    if (mobile) siderCollapsed.value = true
  },
)

const rootPath = ref(props.initialPath || editorStore.rootPath || '/')

const editorPaneRef = ref<InstanceType<typeof EditorPane>>()
const toolbarRef = ref<InstanceType<typeof EditorToolbar>>()

const showSettings = ref(false)

function handleSearch() {
  const editor = editorPaneRef.value?.getEditor()
  if (editor) {
    editor.getAction('actions.find')?.run()
  }
}

function handleReplace() {
  const editor = editorPaneRef.value?.getEditor()
  if (editor) {
    editor.getAction('editor.action.startFindReplaceAction')?.run()
  }
}

function handleGoto() {
  const editor = editorPaneRef.value?.getEditor()
  if (editor) {
    // gotoLine 须在编辑器聚焦后执行
    editor.focus()
    editor.getAction('editor.action.gotoLine')?.run()
  }
}

function handleSettings() {
  showSettings.value = true
}

watch(rootPath, (newPath) => {
  editorStore.setRootPath(newPath)
})

function handleKeydown(e: KeyboardEvent) {
  if (props.active === false) return
  const isMac = /Mac|iPod|iPhone|iPad/.test(navigator.userAgent)
  const modKey = isMac ? e.metaKey : e.ctrlKey

  if (modKey && e.key === 's' && !e.shiftKey) {
    e.preventDefault()
    toolbarRef.value?.save()
  }
  if (modKey && e.shiftKey && e.key.toLowerCase() === 's') {
    e.preventDefault()
    toolbarRef.value?.saveAll()
  }
  if (e.key === 'F5' || (modKey && e.key === 'r')) {
    e.preventDefault()
    toolbarRef.value?.refresh()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <div class="file-editor-view">
    <EditorToolbar
      ref="toolbarRef"
      @search="handleSearch"
      @replace="handleReplace"
      @goto="handleGoto"
      @settings="handleSettings"
    />

    <div class="flex-1 overflow-hidden">
      <n-layout has-sider class="h-full">
        <n-layout-sider
          bordered
          :collapsed="siderCollapsed"
          :collapsed-width="0"
          :width="siderWidth"
          show-trigger="bar"
          collapse-mode="width"
          @update:collapsed="siderCollapsed = $event"
          class="file-tree-sider"
        >
          <FileTree v-model:root-path="rootPath" />
        </n-layout-sider>

        <n-layout class="h-full overflow-hidden">
          <div class="flex flex-col h-full min-w-0 overflow-hidden">
            <EditorPane ref="editorPaneRef" />
            <EditorStatusBar />
          </div>
        </n-layout>
      </n-layout>
    </div>

    <app-modal v-model:show="showSettings" size="sm" :title="$gettext('Editor Settings')">
      <n-scrollbar style="max-height: 70vh">
        <n-form v-bind="formLayout" class="settings-form">
          <n-divider title-placement="left">{{ $gettext('Basic') }}</n-divider>

          <n-form-item :label="$gettext('Tab Size')">
            <n-input-number
              v-model:value="editorStore.settings.tabSize"
              :min="1"
              :max="8"
              @update:value="(v: number | null) => editorStore.updateSettings({ tabSize: v || 4 })"
            />
          </n-form-item>
          <n-form-item :label="$gettext('Use Spaces')">
            <n-switch
              :value="editorStore.settings.insertSpaces"
              @update:value="(v: boolean) => editorStore.updateSettings({ insertSpaces: v })"
            />
          </n-form-item>
          <n-form-item :label="$gettext('Font Size')">
            <n-input-number
              v-model:value="editorStore.settings.fontSize"
              :min="10"
              :max="24"
              @update:value="
                (v: number | null) => editorStore.updateSettings({ fontSize: v || 14 })
              "
            />
          </n-form-item>
          <n-form-item :label="$gettext('Word Wrap')">
            <n-select
              :value="editorStore.settings.wordWrap"
              :options="[
                { label: $gettext('Off'), value: 'off' },
                { label: $gettext('On'), value: 'on' },
                { label: $gettext('Word Wrap Column'), value: 'wordWrapColumn' },
                { label: $gettext('Bounded'), value: 'bounded' },
              ]"
              @update:value="
                (v: 'on' | 'off' | 'wordWrapColumn' | 'bounded') =>
                  editorStore.updateSettings({ wordWrap: v })
              "
            />
          </n-form-item>
          <n-form-item :label="$gettext('Show Minimap')">
            <n-switch
              :value="editorStore.settings.minimap"
              @update:value="(v: boolean) => editorStore.updateSettings({ minimap: v })"
            />
          </n-form-item>

          <n-divider title-placement="left">{{ $gettext('Display') }}</n-divider>

          <n-form-item :label="$gettext('Line Numbers')">
            <n-select
              :value="editorStore.settings.lineNumbers"
              :options="[
                { label: $gettext('On'), value: 'on' },
                { label: $gettext('Off'), value: 'off' },
                { label: $gettext('Relative'), value: 'relative' },
                { label: $gettext('Interval'), value: 'interval' },
              ]"
              @update:value="
                (v: 'on' | 'off' | 'relative' | 'interval') =>
                  editorStore.updateSettings({ lineNumbers: v })
              "
            />
          </n-form-item>
          <n-form-item :label="$gettext('Render Whitespace')">
            <n-select
              :value="editorStore.settings.renderWhitespace"
              :options="[
                { label: $gettext('None'), value: 'none' },
                { label: $gettext('Boundary'), value: 'boundary' },
                { label: $gettext('Selection'), value: 'selection' },
                { label: $gettext('Trailing'), value: 'trailing' },
                { label: $gettext('All'), value: 'all' },
              ]"
              @update:value="
                (v: 'none' | 'boundary' | 'selection' | 'trailing' | 'all') =>
                  editorStore.updateSettings({ renderWhitespace: v })
              "
            />
          </n-form-item>
          <n-form-item :label="$gettext('Bracket Colorization')">
            <n-switch
              :value="editorStore.settings.bracketPairColorization"
              @update:value="
                (v: boolean) => editorStore.updateSettings({ bracketPairColorization: v })
              "
            />
          </n-form-item>
          <n-form-item :label="$gettext('Indent Guides')">
            <n-switch
              :value="editorStore.settings.guides"
              @update:value="(v: boolean) => editorStore.updateSettings({ guides: v })"
            />
          </n-form-item>
          <n-form-item :label="$gettext('Code Folding')">
            <n-switch
              :value="editorStore.settings.folding"
              @update:value="(v: boolean) => editorStore.updateSettings({ folding: v })"
            />
          </n-form-item>

          <n-divider title-placement="left">{{ $gettext('Cursor') }}</n-divider>

          <n-form-item :label="$gettext('Cursor Style')">
            <n-select
              :value="editorStore.settings.cursorStyle"
              :options="[
                { label: $gettext('Line'), value: 'line' },
                { label: $gettext('Block'), value: 'block' },
                { label: $gettext('Underline'), value: 'underline' },
                { label: $gettext('Line Thin'), value: 'line-thin' },
                { label: $gettext('Block Outline'), value: 'block-outline' },
                { label: $gettext('Underline Thin'), value: 'underline-thin' },
              ]"
              @update:value="
                (
                  v:
                    | 'line'
                    | 'block'
                    | 'underline'
                    | 'line-thin'
                    | 'block-outline'
                    | 'underline-thin',
                ) => editorStore.updateSettings({ cursorStyle: v })
              "
            />
          </n-form-item>
          <n-form-item :label="$gettext('Cursor Blinking')">
            <n-select
              :value="editorStore.settings.cursorBlinking"
              :options="[
                { label: $gettext('Blink'), value: 'blink' },
                { label: $gettext('Smooth'), value: 'smooth' },
                { label: $gettext('Phase'), value: 'phase' },
                { label: $gettext('Expand'), value: 'expand' },
                { label: $gettext('Solid'), value: 'solid' },
              ]"
              @update:value="
                (v: 'blink' | 'smooth' | 'phase' | 'expand' | 'solid') =>
                  editorStore.updateSettings({ cursorBlinking: v })
              "
            />
          </n-form-item>
          <n-form-item :label="$gettext('Smooth Scrolling')">
            <n-switch
              :value="editorStore.settings.smoothScrolling"
              @update:value="(v: boolean) => editorStore.updateSettings({ smoothScrolling: v })"
            />
          </n-form-item>

          <n-divider title-placement="left">{{ $gettext('Behavior') }}</n-divider>

          <n-form-item :label="$gettext('Mouse Wheel Zoom')">
            <n-switch
              :value="editorStore.settings.mouseWheelZoom"
              @update:value="(v: boolean) => editorStore.updateSettings({ mouseWheelZoom: v })"
            />
          </n-form-item>
          <n-form-item :label="$gettext('Format On Paste')">
            <n-switch
              :value="editorStore.settings.formatOnPaste"
              @update:value="(v: boolean) => editorStore.updateSettings({ formatOnPaste: v })"
            />
          </n-form-item>
          <n-form-item :label="$gettext('Format On Type')">
            <n-switch
              :value="editorStore.settings.formatOnType"
              @update:value="(v: boolean) => editorStore.updateSettings({ formatOnType: v })"
            />
          </n-form-item>
        </n-form>
      </n-scrollbar>
    </app-modal>
  </div>
</template>

<style scoped lang="scss">
.file-editor-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  background: var(--n-card-color);
}

.file-tree-sider {
  height: 100%;

  :deep(.n-layout-sider-scroll-container) {
    height: 100%;
  }
}

.settings-form {
  :deep(.n-input-number) {
    width: 180px;
  }

  :deep(.n-select) {
    width: 180px;
  }
}
</style>
