<script setup lang="ts">
import type { TreeOption } from 'naive-ui'
import { NInput, useThemeVars } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import file from '@/api/panel/file'
import TheIcon from '@/components/custom/TheIcon.vue'
import { useEditorOps } from '@/components/file-editor/composables/useEditorOps'
import { useConfirm } from '@/components/system/composables/useConfirm'
import { useEditorStore } from '@/stores'
import { getExt, getIconByExt } from '@/utils/file'

const { $gettext } = useGettext()
const editorStore = useEditorStore()
const { openInEditor } = useEditorOps()
const { confirmAction } = useConfirm()
const themeVars = useThemeVars()

const props = defineProps<{
  rootPath: string
}>()

const emit = defineEmits<{
  (e: 'update:rootPath', path: string): void
}>()

const treeData = ref<TreeOption[]>([])
const expandedKeys = ref<string[]>([])
const selectedKeys = ref<string[]>([])
const loading = ref(false)
const searchKeyword = ref('')
const searchLoading = ref(false)
const searchResults = ref<TreeOption[]>([])
const isSearchMode = computed(() => searchKeyword.value.trim().length > 0)

const inlineCreateType = ref<'file' | 'dir' | null>(null)
const inlineCreateName = ref('')
const inlineCreateParentPath = ref('')
const inlineCreateLoading = ref(false)

const INLINE_CREATE_KEY = '__inline_create__'

function createInlineNode(): TreeOption {
  return {
    key: INLINE_CREATE_KEY,
    label: '',
    isLeaf: true,
    prefix: () =>
      h(TheIcon, {
        icon: inlineCreateType.value === 'dir' ? 'mdi:folder' : 'mdi:file-outline',
        size: 18,
        color: inlineCreateType.value === 'dir' ? '#f59e0b' : '#6b7280',
      }),
  }
}

// flat 时都作叶子，搜索结果中的目录点击即跳转
function toNodes(items: any[], flat = false): TreeOption[] {
  return [...items]
    .sort((a, b) => {
      if (a.dir && !b.dir) return -1
      if (!a.dir && b.dir) return 1
      return a.name.localeCompare(b.name)
    })
    .map((item) => ({
      key: item.full,
      label: item.name,
      isLeaf: flat || !item.dir,
      isDir: item.dir,
      prefix: () =>
        h(TheIcon, {
          icon: item.dir ? 'mdi:folder' : getIconByExt(getExt(item.name)),
          size: 18,
          color: item.dir ? '#f59e0b' : '#6b7280',
        }),
    }))
}

async function loadDirectory(path: string): Promise<TreeOption[]> {
  const data = await file.list(path, '', false, 'name', 1, 1000)
  return toNodes(data.items || [])
}

// 丢弃根目录快速切换时迟到的旧结果
let treeSeq = 0

// 刷新后靠保留的 expandedKeys 自动展开
async function initTree() {
  const seq = ++treeSeq
  loading.value = true
  const nodes = await loadDirectory(props.rootPath).catch(() => [])
  if (seq !== treeSeq) return
  treeData.value = nodes
  loading.value = false
}

async function reloadParent(parentPath: string) {
  if (parentPath === props.rootPath) {
    await initTree()
  } else {
    const parentNode = findNode(treeData.value, parentPath)
    if (parentNode) {
      parentNode.children = await loadDirectory(parentPath)
    }
  }
  window.$bus.emit('file:refresh')
}

async function handleLoad(node: TreeOption): Promise<void> {
  if (node.isLeaf) return
  try {
    node.children = await loadDirectory(node.key as string)
  } catch {
    node.children = []
  }
}

function handleExpandedKeysUpdate(keys: string[]) {
  expandedKeys.value = keys
}

function handleSelect(keys: string[], option: (TreeOption | null)[]) {
  if (keys.length === 0) return
  selectedKeys.value = keys

  const node = option[0]
  if (!node) return

  const isDir = (node as any)?.isDir

  if (isSearchMode.value && isDir) {
    const path = node.key as string
    searchKeyword.value = ''
    emit('update:rootPath', path)
    return
  }

  if (node && node.isLeaf && !isDir) {
    openInEditor(node.key as string)
  }
}

function handleGoUp() {
  const parts = props.rootPath.split('/').filter(Boolean)
  if (parts.length > 0) {
    parts.pop()
    const newPath = '/' + parts.join('/')
    emit('update:rootPath', newPath || '/')
  }
}

function handleRefresh() {
  initTree()
}

function showCreate(type: 'file' | 'dir') {
  if (inlineCreateType.value) {
    cancelInlineCreate()
  }

  inlineCreateType.value = type
  inlineCreateName.value = ''

  if (selectedKeys.value.length > 0) {
    const selectedKey = selectedKeys.value[0] ?? ''
    const selectedNode = findNode(treeData.value, selectedKey)
    if (selectedNode && !selectedNode.isLeaf) {
      inlineCreateParentPath.value = selectedKey
      if (!expandedKeys.value.includes(selectedKey)) {
        expandedKeys.value = [...expandedKeys.value, selectedKey]
      }
    } else {
      const parts = selectedKey.split('/')
      parts.pop()
      inlineCreateParentPath.value = parts.join('/') || props.rootPath
    }
  } else {
    inlineCreateParentPath.value = props.rootPath
  }

  insertInlineNode()
}

function findNode(nodes: TreeOption[], key: string): TreeOption | null {
  for (const node of nodes) {
    if (node.key === key) return node
    if (node.children) {
      const found = findNode(node.children, key)
      if (found) return found
    }
  }
  return null
}

function insertInlineNode() {
  const inlineNode = createInlineNode()

  if (inlineCreateParentPath.value === props.rootPath) {
    removeInlineNode()
    treeData.value = [inlineNode, ...treeData.value]
  } else {
    const parentNode = findNode(treeData.value, inlineCreateParentPath.value)
    if (parentNode) {
      removeInlineNode()
      if (!parentNode.children) {
        parentNode.children = []
      }
      parentNode.children = [inlineNode, ...parentNode.children]
    }
  }
}

function removeInlineNode() {
  treeData.value = treeData.value.filter((n) => n.key !== INLINE_CREATE_KEY)

  function removeFromChildren(nodes: TreeOption[]) {
    for (const node of nodes) {
      if (node.children) {
        node.children = node.children.filter((n) => n.key !== INLINE_CREATE_KEY)
        removeFromChildren(node.children)
      }
    }
  }
  removeFromChildren(treeData.value)
}

function cancelInlineCreate() {
  removeInlineNode()
  inlineCreateType.value = null
  inlineCreateName.value = ''
  inlineCreateParentPath.value = ''
}

// 回车与失焦都会触发
async function confirmInlineCreate() {
  if (inlineCreateLoading.value) return
  if (!inlineCreateName.value.trim()) {
    cancelInlineCreate()
    return
  }

  const fullPath = `${inlineCreateParentPath.value}/${inlineCreateName.value}`.replace(/\/+/g, '/')
  const isDir = inlineCreateType.value === 'dir'

  inlineCreateLoading.value = true
  try {
    await file.create(fullPath, isDir)
  } finally {
    inlineCreateLoading.value = false
  }
  window.$message.success($gettext('Created successfully'))

  const parentPath = inlineCreateParentPath.value
  const createdPath = fullPath

  cancelInlineCreate()

  await reloadParent(parentPath)

  if (!isDir) {
    editorStore.openFile(createdPath, '')
  }
}

// 丢弃迟到的旧搜索结果
let searchSeq = 0

async function doSearch(keyword: string) {
  const seq = ++searchSeq
  if (!keyword.trim()) {
    searchResults.value = []
    searchLoading.value = false
    return
  }

  searchLoading.value = true
  const data = await file.list(props.rootPath, keyword, true, 'name', 1, 100).catch(() => null)
  if (seq !== searchSeq) return
  searchResults.value = toNodes(data?.items || [], true)
  searchLoading.value = false
}

watchDebounced(searchKeyword, doSearch, { debounce: 300 })

function renderLabel({ option }: { option: TreeOption }) {
  if (option.key === INLINE_CREATE_KEY) {
    return h(NInput, {
      value: inlineCreateName.value,
      'onUpdate:value': (v: string) => {
        inlineCreateName.value = v
      },
      size: 'tiny',
      placeholder:
        inlineCreateType.value === 'dir' ? $gettext('Folder name') : $gettext('File name'),
      autofocus: true,
      disabled: inlineCreateLoading.value,
      loading: inlineCreateLoading.value || undefined,
      style: { width: '120px' },
      onKeyup: (e: KeyboardEvent) => {
        e.stopPropagation()
        if (e.key === 'Enter') {
          confirmInlineCreate()
        } else if (e.key === 'Escape') {
          cancelInlineCreate()
        }
      },
      onBlur: () => {
        setTimeout(() => {
          if (inlineCreateType.value && !inlineCreateLoading.value) {
            if (inlineCreateName.value.trim()) {
              confirmInlineCreate()
            } else {
              cancelInlineCreate()
            }
          }
        }, 150)
      },
      onClick: (e: MouseEvent) => {
        e.stopPropagation()
      },
    })
  }

  if (option.key === inlineRenameKey.value) {
    return h(NInput, {
      value: inlineRenameName.value,
      'onUpdate:value': (v: string) => {
        inlineRenameName.value = v
      },
      size: 'tiny',
      autofocus: true,
      disabled: inlineRenameLoading.value,
      loading: inlineRenameLoading.value || undefined,
      style: { width: '120px' },
      onKeyup: (e: KeyboardEvent) => {
        e.stopPropagation()
        if (e.key === 'Enter') {
          confirmInlineRename()
        } else if (e.key === 'Escape') {
          cancelInlineRename()
        }
      },
      onBlur: () => {
        setTimeout(() => {
          if (inlineRenameKey.value && !inlineRenameLoading.value) {
            if (inlineRenameName.value.trim()) {
              confirmInlineRename()
            } else {
              cancelInlineRename()
            }
          }
        }, 150)
      },
      onClick: (e: MouseEvent) => {
        e.stopPropagation()
      },
    })
  }

  return option.label as string
}

function renderSearchLabel({ option }: { option: TreeOption }) {
  const fullPath = option.key as string
  const relativePath = fullPath.startsWith(props.rootPath)
    ? fullPath.slice(props.rootPath.length).replace(/^\//, '')
    : fullPath
  return relativePath || option.label
}

const isEditingPath = ref(false)
const editingPath = ref('')
const pathInputRef = ref<HTMLInputElement | null>(null)

const showContextMenu = ref(false)
const contextMenuX = ref(0)
const contextMenuY = ref(0)
const contextMenuNode = ref<TreeOption | null>(null)

const inlineRenameKey = ref<string | null>(null)
const inlineRenameName = ref('')
const inlineRenameLoading = ref(false)

const contextMenuOptions = computed(() => {
  if (!contextMenuNode.value) return []
  const isDir = !contextMenuNode.value.isLeaf
  const options = [
    { label: $gettext('Rename'), key: 'rename' },
    { label: $gettext('Delete'), key: 'delete', props: { style: { color: 'red' } } },
  ]
  if (!isDir) {
    options.unshift({ label: $gettext('Download'), key: 'download' })
  }
  return options
})

function handleContextMenu(e: MouseEvent, option: TreeOption) {
  if (option.key === INLINE_CREATE_KEY) return

  e.preventDefault()
  e.stopPropagation()
  showContextMenu.value = false
  nextTick(() => {
    contextMenuNode.value = option
    contextMenuX.value = e.clientX
    contextMenuY.value = e.clientY
    showContextMenu.value = true
  })
}

function handleContextMenuClose() {
  showContextMenu.value = false
  contextMenuNode.value = null
}

function handleContextMenuSelect(key: string) {
  if (!contextMenuNode.value) return

  const nodePath = contextMenuNode.value.key as string
  const nodeName = contextMenuNode.value.label as string

  switch (key) {
    case 'rename':
      startInlineRename(nodePath, nodeName)
      break
    case 'delete':
      handleDelete(nodePath, nodeName)
      break
    case 'download':
      handleDownload(nodePath)
      break
  }

  handleContextMenuClose()
}

function startInlineRename(path: string, name: string) {
  inlineRenameKey.value = path
  inlineRenameName.value = name
}

function cancelInlineRename() {
  inlineRenameKey.value = null
  inlineRenameName.value = ''
}

// 回车与失焦都会触发
async function confirmInlineRename() {
  if (inlineRenameLoading.value) return
  if (!inlineRenameKey.value || !inlineRenameName.value.trim()) {
    cancelInlineRename()
    return
  }

  const oldPath = inlineRenameKey.value
  const oldName = oldPath.split('/').pop() || ''
  const newName = inlineRenameName.value.trim()

  if (oldName === newName) {
    cancelInlineRename()
    return
  }

  const parentPath = oldPath.substring(0, oldPath.lastIndexOf('/')) || '/'
  const newPath = `${parentPath}/${newName}`.replace(/\/+/g, '/')

  inlineRenameLoading.value = true
  try {
    // 后端对已存在的目标会静默跳过，须先检查
    const exists = await file.exist([newPath])
    if (exists[0]) {
      window.$message.error($gettext('Target name already exists'))
      return
    }
    await file.move([{ source: oldPath, target: newPath, force: false }])
  } finally {
    inlineRenameLoading.value = false
  }
  window.$message.success($gettext('Renamed successfully'))

  editorStore.movePath(oldPath, newPath)

  const migrate = (key: string) => {
    if (key === oldPath) return newPath
    if (key.startsWith(oldPath + '/')) return newPath + key.slice(oldPath.length)
    return key
  }
  expandedKeys.value = expandedKeys.value.map(migrate)
  selectedKeys.value = selectedKeys.value.map(migrate)

  cancelInlineRename()

  await reloadParent(parentPath)
}

function handleDelete(path: string, name: string) {
  confirmAction({
    title: $gettext('Delete'),
    content: $gettext('Are you sure you want to delete %{ name }?', { name }),
    positiveText: $gettext('Delete'),
    onConfirm: async () => {
      await file.delete(path)
      window.$message.success($gettext('Deleted successfully'))

      editorStore.closePath(path)

      // 不等待刷新，避免刷新失败让确认弹窗停留
      reloadParent(path.substring(0, path.lastIndexOf('/')) || '/')
    },
  })
}

function handleDownload(path: string) {
  window.open('/api/file/download?path=' + encodeURIComponent(path))
}

function nodeProps({ option }: { option: TreeOption }) {
  return {
    onContextmenu: (e: MouseEvent) => handleContextMenu(e, option),
  }
}

function startEditPath() {
  editingPath.value = props.rootPath
  isEditingPath.value = true
  nextTick(() => {
    pathInputRef.value?.focus()
    pathInputRef.value?.select()
  })
}

function confirmEditPath() {
  const newPath = editingPath.value.trim()
  if (newPath && newPath !== props.rootPath) {
    const normalizedPath = newPath.startsWith('/') ? newPath : '/' + newPath
    emit('update:rootPath', normalizedPath)
  }
  isEditingPath.value = false
}

function cancelEditPath() {
  isEditingPath.value = false
  editingPath.value = ''
}

watch(
  () => props.rootPath,
  () => {
    initTree()
  },
)

// 选中项跟随编辑器当前标签页
watch(
  () => editorStore.activeTabPath,
  (path) => {
    if (path) {
      selectedKeys.value = [path]
    }
  },
  { immediate: true },
)

onMounted(() => {
  initTree()
})
</script>

<template>
  <div class="file-tree">
    <div class="file-tree-toolbar">
      <n-button-group size="small">
        <n-button quaternary @click="handleGoUp" :title="$gettext('Go Up')">
          <template #icon>
            <i-mdi-arrow-up />
          </template>
        </n-button>
        <n-button quaternary @click="handleRefresh" :title="$gettext('Refresh')">
          <template #icon>
            <i-mdi-refresh />
          </template>
        </n-button>
        <n-popselect
          :options="[
            { label: $gettext('New File'), value: 'file' },
            { label: $gettext('New Folder'), value: 'dir' },
          ]"
          @update:value="showCreate"
        >
          <n-button quaternary :title="$gettext('New')">
            <template #icon>
              <i-mdi-plus />
            </template>
          </n-button>
        </n-popselect>
      </n-button-group>
      <n-input
        v-model:value="searchKeyword"
        size="small"
        :placeholder="$gettext('Search')"
        clearable
        class="flex-1 min-w-0"
      >
        <template #prefix>
          <i-mdi-magnify />
        </template>
      </n-input>
    </div>

    <div class="current-path" @click="startEditPath" v-if="!isEditingPath">
      <the-icon icon="mdi:folder-open" :size="14" class="path-icon" />
      <n-ellipsis :tooltip="{ width: 300 }">
        {{ rootPath }}
      </n-ellipsis>
      <the-icon icon="mdi:pencil" :size="12" class="edit-icon" />
    </div>
    <div class="current-path editing" v-else>
      <n-input
        ref="pathInputRef"
        v-model:value="editingPath"
        size="tiny"
        :placeholder="$gettext('Enter path')"
        @keyup.enter="confirmEditPath"
        @keydown.escape="cancelEditPath"
        @blur="confirmEditPath"
      >
        <template #prefix>
          <the-icon icon="mdi:folder-open" :size="14" />
        </template>
      </n-input>
    </div>

    <div class="tree-container">
      <n-spin v-if="isSearchMode" :show="searchLoading" class="tree-spin">
        <n-tree
          v-if="searchResults.length > 0"
          block-line
          :data="searchResults"
          :selected-keys="selectedKeys"
          :render-label="renderSearchLabel"
          :node-props="nodeProps"
          @update:selected-keys="handleSelect"
          selectable
          virtual-scroll
          class="file-tree-content"
          style="height: 100%"
        />
        <n-empty
          v-else-if="!searchLoading"
          :description="$gettext('No results found')"
          class="px-5 py-10"
        />
      </n-spin>
      <n-spin v-else :show="loading" class="tree-spin">
        <n-tree
          v-if="treeData.length > 0"
          block-line
          :data="treeData"
          :expanded-keys="expandedKeys"
          :selected-keys="selectedKeys"
          :on-load="handleLoad"
          :render-label="renderLabel"
          :node-props="nodeProps"
          @update:expanded-keys="handleExpandedKeysUpdate"
          @update:selected-keys="handleSelect"
          selectable
          expand-on-click
          virtual-scroll
          class="file-tree-content"
          style="height: 100%"
        />
        <n-empty
          v-else-if="!loading"
          :description="$gettext('No data')"
          class="flex flex-col h-full items-center justify-center"
        />
      </n-spin>
    </div>

    <n-dropdown
      placement="bottom-start"
      trigger="manual"
      :x="contextMenuX"
      :y="contextMenuY"
      :options="contextMenuOptions"
      :show="showContextMenu"
      @select="handleContextMenuSelect"
      @clickoutside="handleContextMenuClose"
    />
  </div>
</template>

<style scoped lang="scss">
.file-tree {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.file-tree-toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  border-bottom: 1px solid v-bind('themeVars.borderColor');
  flex-shrink: 0;
}

.current-path {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  min-height: 32px;
  box-sizing: border-box;
  font-size: 12px;
  color: v-bind('themeVars.textColor3');
  border-bottom: 1px solid v-bind('themeVars.borderColor');
  flex-shrink: 0;
  cursor: pointer;
  transition: background-color 0.2s;

  &:hover:not(.editing) {
    background-color: v-bind('themeVars.buttonColor2Hover');

    .edit-icon {
      opacity: 1;
    }
  }

  &.editing {
    cursor: default;
    padding: 4px 8px;
  }

  .path-icon {
    flex-shrink: 0;
    color: #f59e0b;
  }

  .edit-icon {
    flex-shrink: 0;
    margin-left: auto;
    opacity: 0;
    transition: opacity 0.2s;
  }

  :deep(.n-input) {
    flex: 1;
  }
}

.tree-container {
  flex: 1;
  overflow: hidden;
  min-height: 0;
}

.tree-spin {
  height: 100%;

  :deep(.n-spin-content) {
    height: 100%;
  }
}

.file-tree-content {
  height: 100%;
  overflow: auto;
}
</style>
