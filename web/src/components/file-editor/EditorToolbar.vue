<script setup lang="ts">
import { useThemeVars } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import { useEditorOps } from '@/components/file-editor/composables/useEditorOps'
import { useConfirm } from '@/components/system/composables/useConfirm'
import { useEditorStore } from '@/stores'

const { $gettext } = useGettext()
const editorStore = useEditorStore()
const { loadTab, saveTab, saveTabs } = useEditorOps()
const { confirmAction } = useConfirm()
const themeVars = useThemeVars()

const emit = defineEmits<{
  (e: 'search'): void
  (e: 'replace'): void
  (e: 'goto'): void
  (e: 'settings'): void
}>()

const saving = ref(false)
const savingAll = ref(false)

// 快捷键不受按钮加载态限制，须自行防重
async function handleSave() {
  if (saving.value) return
  const tab = editorStore.activeTab
  if (!tab) {
    window.$message.warning($gettext('No file to save'))
    return
  }

  if (!tab.modified) {
    window.$message.info($gettext('No changes to save'))
    return
  }

  saving.value = true
  if (await saveTab(tab.path)) {
    window.$message.success($gettext('Saved successfully'))
  }
  saving.value = false
}

async function handleSaveAll() {
  if (savingAll.value) return
  const paths = editorStore.unsavedTabs.map((t) => t.path)
  if (paths.length === 0) {
    window.$message.info($gettext('No changes to save'))
    return
  }

  savingAll.value = true
  const failed = await saveTabs(paths)
  savingAll.value = false

  if (failed.length === 0) {
    window.$message.success($gettext('All files saved successfully'))
  } else {
    window.$message.warning(
      $gettext('Saved %{ success } files, %{ fail } failed', {
        success: paths.length - failed.length,
        fail: failed.length,
      }),
    )
  }
}

function handleRefresh() {
  const tab = editorStore.activeTab
  if (!tab || tab.loading) return

  if (tab.modified) {
    confirmAction({
      title: $gettext('Unsaved Changes'),
      content: $gettext('This file has unsaved changes. Refreshing will discard them. Continue?'),
      positiveText: $gettext('Refresh'),
      onConfirm: () => doRefresh(tab.path),
    })
  } else {
    doRefresh(tab.path)
  }
}

async function doRefresh(path: string) {
  if (await loadTab(path)) {
    window.$message.success($gettext('Refreshed successfully'))
  }
}

function handleSearch() {
  emit('search')
}

function handleReplace() {
  emit('replace')
}

function handleGoto() {
  emit('goto')
}

function handleSettings() {
  emit('settings')
}

function handleFontSizeChange(value: number | null) {
  if (value !== null) {
    editorStore.updateSettings({ fontSize: value })
  }
}

function handleToggleMinimap() {
  editorStore.updateSettings({ minimap: !editorStore.settings.minimap })
}

function handleToggleWordWrap() {
  const current = editorStore.settings.wordWrap
  editorStore.updateSettings({ wordWrap: current === 'on' ? 'off' : 'on' })
}

defineExpose({
  save: handleSave,
  saveAll: handleSaveAll,
  refresh: handleRefresh,
})
</script>

<template>
  <div class="editor-toolbar">
    <n-flex align="center">
      <n-button-group size="small">
        <n-button
          @click="handleSave"
          :disabled="!editorStore.activeTab?.modified"
          :loading="saving"
          :title="$gettext('Save (Ctrl+S)')"
        >
          <template #icon>
            <i-mdi-content-save />
          </template>
          {{ $gettext('Save') }}
        </n-button>
        <n-button
          @click="handleSaveAll"
          :disabled="!editorStore.hasUnsavedFiles"
          :loading="savingAll"
          :title="$gettext('Save All (Ctrl+Shift+S)')"
        >
          <template #icon>
            <i-mdi-content-save-all />
          </template>
          {{ $gettext('Save All') }}
        </n-button>
        <n-button
          @click="handleRefresh"
          :disabled="!editorStore.activeTab"
          :title="$gettext('Refresh')"
        >
          <template #icon>
            <i-mdi-refresh />
          </template>
          {{ $gettext('Refresh') }}
        </n-button>
      </n-button-group>

      <n-divider vertical />

      <n-button-group size="small">
        <n-button
          @click="handleSearch"
          :disabled="!editorStore.activeTab"
          :title="$gettext('Search (Ctrl+F)')"
        >
          <template #icon>
            <i-mdi-magnify />
          </template>
          {{ $gettext('Search') }}
        </n-button>
        <n-button
          @click="handleReplace"
          :disabled="!editorStore.activeTab"
          :title="$gettext('Replace (Ctrl+H)')"
        >
          <template #icon>
            <i-mdi-find-replace />
          </template>
          {{ $gettext('Replace') }}
        </n-button>
        <n-button
          @click="handleGoto"
          :disabled="!editorStore.activeTab"
          :title="$gettext('Go to Line (Ctrl+G)')"
        >
          <template #icon>
            <i-mdi-arrow-right-bold />
          </template>
          {{ $gettext('Go to') }}
        </n-button>
      </n-button-group>

      <n-divider vertical />

      <n-input-number
        :value="editorStore.settings.fontSize"
        @update:value="handleFontSizeChange"
        size="small"
        button-placement="both"
        :min="10"
        :max="24"
        :show-button="true"
        class="w-20"
      >
        <template #minus-icon>
          <i-mdi-format-font-size-decrease />
        </template>
        <template #add-icon>
          <i-mdi-format-font-size-increase />
        </template>
      </n-input-number>

      <n-button
        size="small"
        :type="editorStore.settings.wordWrap === 'on' ? 'primary' : 'default'"
        @click="handleToggleWordWrap"
        :title="$gettext('Toggle Word Wrap')"
      >
        <template #icon>
          <i-mdi-wrap />
        </template>
      </n-button>

      <n-button
        size="small"
        :type="editorStore.settings.minimap ? 'primary' : 'default'"
        @click="handleToggleMinimap"
        :title="$gettext('Toggle Minimap')"
      >
        <template #icon>
          <i-mdi-map-outline />
        </template>
      </n-button>

      <div class="spacer" />

      <n-button size="small" quaternary @click="handleSettings" :title="$gettext('Settings')">
        <template #icon>
          <i-mdi-cog />
        </template>
      </n-button>
    </n-flex>
  </div>
</template>

<style scoped lang="scss">
.editor-toolbar {
  padding: 8px 12px;
  border-bottom: 1px solid v-bind('themeVars.borderColor');
  background: v-bind('themeVars.cardColor');
  flex-shrink: 0;
}

.spacer {
  flex: 1;
}
</style>
