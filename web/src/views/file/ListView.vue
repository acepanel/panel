<script setup lang="ts">
import copy2clipboard from '@vavt/copy2clipboard'
import type { DropdownOption } from 'naive-ui'
import {
  NButton,
  NCheckbox,
  NEllipsis,
  NFlex,
  NPopselect,
  NSpin,
  NTag,
  useThemeVars,
} from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import file from '@/api/panel/file'
import tamper from '@/api/panel/tamper'
import { hasOpenWindow } from '@/components/common/composables/useWindowStack'
import { useBus } from '@/components/system/composables/useBus'
import { useConfirm } from '@/components/system/composables/useConfirm'
import { usePagedTable } from '@/components/system/composables/usePagedTable'
import { useResponsive } from '@/components/system/composables/useResponsive'
import { useFileStore, useTaskQueueStore } from '@/stores'
import { checkPath, getExt, getIconByExt, isCompress, isImage } from '@/utils/file'
import { useBoxSelection } from '@/views/file/composables/useBoxSelection'
import { useFileOps } from '@/views/file/composables/useFileOps'
import { useInlineEdit } from '@/views/file/composables/useInlineEdit'
import { usePaste } from '@/views/file/composables/usePaste'
import PreviewModal from '@/views/file/PreviewModal.vue'
import PropertyModal from '@/views/file/PropertyModal.vue'
import ShareModal from '@/views/file/ShareModal.vue'
import type { FileInfo } from '@/views/file/types'

const { $gettext } = useGettext()
const themeVars = useThemeVars()
const fileStore = useFileStore()
const taskQueue = useTaskQueueStore()
const { pasting, handlePaste: doPaste } = usePaste()
const { deletePaths, markClipboard, toggleFavorite } = useFileOps()
const { confirmAction } = useConfirm()
const { isMobile } = useResponsive()

const props = defineProps<{
  tabId: string
}>()

const sort = computed(() => fileStore.sort)

const tab = computed(() => fileStore.tabs.find((t) => t.id === props.tabId)!)
const path = computed({
  get: () => tab.value.path,
  set: (v: string) => fileStore.updateTabPath(props.tabId, v),
})
const keyword = computed(() => tab.value.keyword)
const sub = computed(() => tab.value.sub)
const marked = computed(() => fileStore.clipboard.marked)
const markedType = computed(() => fileStore.clipboard.markedType)

// get 可能返回兜底的临时空数组，只能整体赋值
const selected = computed<readonly string[], string[]>({
  get: () => fileStore.selected[props.tabId] ?? [],
  set: (v) => {
    fileStore.selected[props.tabId] = v
  },
})
const selectedSet = computed(() => new Set(selected.value))

const compress = defineModel<boolean>('compress', { type: Boolean, required: true })
const permission = defineModel<boolean>('permission', { type: Boolean, required: true })

const previewModal = ref(false)
const currentFile = ref('')
const propertyModal = ref(false)
const propertyFileInfo = ref<FileInfo | null>(null)
const terminalModal = ref(false)
const terminalPath = ref('')
const shareModal = ref(false)
const shareFile = ref('')

const showDropdown = ref(false)
const selectedRow = ref<any>()
const dropdownX = ref(0)
const dropdownY = ref(0)

const {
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
} = useInlineEdit(path)

const isInSitesDir = (dir: string) => {
  const normalized = dir.replace(/\/+$/, '')
  return normalized === '/opt/ace/sites' || normalized.startsWith('/opt/ace/sites/')
}

const unCompressModal = ref(false)
const unCompressModel = ref({
  path: '',
  file: '',
  setPermission: false,
})

watch(
  () => isInSitesDir(unCompressModel.value.path),
  (inSites) => {
    unCompressModel.value.setPermission = inSites
  },
)

const sizeLoading = ref<Map<string, boolean>>(new Map())
const sizeCache = ref<Map<string, string>>(new Map())

const gridContainerRef = ref<HTMLElement | null>(null)
const { isSelecting, selectionBoxEl, onSelectionStart } = useBoxSelection(
  gridContainerRef,
  selected,
  selectedSet,
)

const hexToRgb = (hex: string) => {
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  return result
    ? `${parseInt(result[1] ?? '0', 16)}, ${parseInt(result[2] ?? '0', 16)}, ${parseInt(result[3] ?? '0', 16)}`
    : '24, 160, 88'
}

const themeStyles = computed(() => {
  const primaryRgb = hexToRgb(themeVars.value.primaryColor)
  return {
    '--primary-color': themeVars.value.primaryColor,
    '--primary-color-hover': `rgba(${primaryRgb}, 0.12)`,
    '--primary-color-hover-deep': `rgba(${primaryRgb}, 0.16)`,
    '--primary-color-border': `rgba(${primaryRgb}, 0.3)`,
    '--primary-color-border-deep': `rgba(${primaryRgb}, 0.4)`,
    '--selection-border': `rgba(${primaryRgb}, 0.5)`,
    '--selection-bg': `rgba(${primaryRgb}, 0.05)`,
    '--warning-color': themeVars.value.warningColor,
    '--hover-bg': themeVars.value.hoverColor,
    '--hover-border': themeVars.value.borderColor,
    '--card-color': themeVars.value.cardColor,
    '--border-color': themeVars.value.borderColor,
    '--text-color': themeVars.value.textColor1,
    '--text-color-3': themeVars.value.textColor3,
  }
})

const handleSort = (key: string) => {
  fileStore.setSort(key)
}

const getSortIcon = (key: string) => {
  if (fileStore.sortKey !== key) return 'mdi:unfold-more-horizontal'
  return fileStore.sortOrder === 'asc' ? 'mdi:chevron-up' : 'mdi:chevron-down'
}

const tamperRunning = ref(false)
const protectedSet = ref<Set<string>>(new Set())

const isProtected = (item: any) => protectedSet.value.has(item.full)

// 防篡改未运行时后端返回全 false
const refreshProtected = (list: any[]) => {
  const paths = list.map((item: any) => item.full)
  if (!paths.length) {
    protectedSet.value = new Set()
    return
  }
  useRequest(tamper.checkPaths(paths)).onSuccess(({ data }: any) => {
    tamperRunning.value = data.running
    protectedSet.value = new Set(Object.keys(data.items || {}).filter((p) => data.items[p]))
  })
}

// 右键菜单无触发按钮，请求放在确认框里
const handleProtect = async (item: any, protect: boolean) => {
  await confirmAction({
    title: protect ? $gettext('Add Protection') : $gettext('Remove Protection'),
    content: protect
      ? $gettext('Add tamper protection for %{ name }?', { name: item.name })
      : $gettext(
          'Remove tamper protection for %{ name }? The matching rule or exclusions will be adjusted accordingly.',
          { name: item.name },
        ),
    positiveText: $gettext('Yes'),
    negativeText: $gettext('No'),
    onConfirm: async () => {
      await tamper.protect(item.full, protect)
      window.$message.success($gettext('Operation successful'))
      refresh()
    },
  })
}

const sharedPaths = ref<Set<string>>(new Set())

const isShared = (item: any) => sharedPaths.value.has(item.full)

const refreshShares = () => {
  useRequest(file.shareList()).onSuccess(({ data }: any) => {
    const now = Date.now()
    sharedPaths.value = new Set(
      (data || [])
        .filter((item: any) => new Date(item.expired_at).getTime() > now)
        .map((item: any) => item.path),
    )
  })
}

const openShare = (item: any) => {
  shareFile.value = item.full
  shareModal.value = true
}

const confirmImmutable = (row: any, onConfirm?: () => unknown) =>
  confirmAction({
    title: $gettext('Warning'),
    content: $gettext(
      '%{ name } has immutable attribute. The panel will temporarily remove the immutable attribute, perform the operation, and then restore the immutable attribute. Do you want to continue?',
      { name: row.name },
    ),
    positiveText: $gettext('Continue'),
    negativeText: $gettext('Cancel'),
    onConfirm,
  })

const isMultiSelect = computed(() => selected.value.length > 1)

const isAllSelected = computed(() => {
  return data.value.length > 0 && selected.value.length === data.value.length
})

const isIndeterminate = computed(() => {
  return selected.value.length > 0 && selected.value.length < data.value.length
})

const toggleSelectAll = () => {
  if (isAllSelected.value) {
    selected.value = []
  } else {
    selected.value = data.value.map((item: any) => item.full)
  }
}

const toggleCheckbox = (item: any) => {
  selected.value = selectedSet.value.has(item.full)
    ? selected.value.filter((p) => p !== item.full)
    : [...selected.value, item.full]
}

const isEmptyContextMenu = ref(false)

// 与 openFile 的分支一一对应
const openLabel = (item: any) => {
  if (item.dir) return $gettext('Open')
  if (isImage(item.name)) return $gettext('Preview')
  if (isCompress(item.name)) return $gettext('Uncompress')
  return $gettext('Edit')
}

const getItemOptions = (item: any): DropdownOption[] => [
  { label: $gettext('Paste'), key: 'paste', show: marked.value.length > 0 },
  { label: openLabel(item), key: 'open' },
  { label: $gettext('Copy'), key: 'copy' },
  { label: $gettext('Move'), key: 'move' },
  { label: $gettext('Permission'), key: 'permission' },
  { label: $gettext('Compress'), key: 'compress' },
  { label: $gettext('Download'), key: 'download' },
  { label: $gettext('Share'), key: 'share', show: !item.dir },
  { label: $gettext('Copy Path'), key: 'copy-path' },
  { label: $gettext('Rename'), key: 'rename' },
  { label: $gettext('Terminal'), key: 'terminal', show: item.dir },
  {
    label: fileStore.isFavorite(item.full)
      ? $gettext('Remove from Favorites')
      : $gettext('Add to Favorites'),
    key: 'favorite',
    show: item.dir,
  },
  {
    label: isProtected(item) ? $gettext('Remove Protection') : $gettext('Add Protection'),
    key: 'protect',
    show: tamperRunning.value,
  },
  { label: $gettext('Properties'), key: 'properties' },
  { label: () => h('span', { style: { color: 'red' } }, $gettext('Delete')), key: 'delete' },
]

const pickItemOptions = (item: any, keys: string[]): DropdownOption[] => {
  const all = getItemOptions(item)
  return keys.flatMap((key) => all.filter((o) => o.key === key && o.show !== false))
}

const moreKeys = [
  'copy',
  'move',
  'permission',
  'compress',
  'share',
  'copy-path',
  'terminal',
  'favorite',
  'protect',
  'properties',
]

const options = computed<DropdownOption[]>(() => {
  if (isEmptyContextMenu.value) {
    const options: DropdownOption[] = [
      { label: $gettext('New File'), key: 'new-file' },
      { label: $gettext('New Folder'), key: 'new-folder' },
    ]
    if (marked.value.length) {
      options.unshift({
        label: $gettext('Paste'),
        key: 'paste',
      })
    }
    return options
  }

  if (isMultiSelect.value) {
    const options: DropdownOption[] = [
      { label: $gettext('Copy'), key: 'copy' },
      { label: $gettext('Move'), key: 'move' },
      { label: $gettext('Compress'), key: 'compress' },
      { label: $gettext('Permission'), key: 'permission' },
      { label: () => h('span', { style: { color: 'red' } }, $gettext('Delete')), key: 'delete' },
    ]
    if (marked.value.length) {
      options.unshift({
        label: $gettext('Paste'),
        key: 'paste',
      })
    }
    return options
  }

  const row = selectedRow.value
  if (row == null) return []
  return pickItemOptions(row, [
    'paste',
    'open',
    'copy',
    'move',
    'permission',
    row.dir ? 'compress' : 'download',
    'share',
    'rename',
    'terminal',
    'favorite',
    'protect',
    'properties',
    'delete',
  ])
})

const openPermissionModal = (row: any) => {
  selected.value = [row.full]
  permission.value = true
}

const calculateDirSize = (dirPath: string) => {
  if (sizeLoading.value.get(dirPath)) return
  sizeLoading.value.set(dirPath, true)
  useRequest(file.size(dirPath))
    .onSuccess(({ data }) => {
      sizeCache.value.set(dirPath, data)
    })
    .onComplete(() => {
      sizeLoading.value.set(dirPath, false)
    })
}

const openFile = (row: any) => {
  if (row.dir) {
    path.value = row.full
    return
  }

  if (isImage(row.name)) {
    currentFile.value = row.full
    previewModal.value = true
  } else if (isCompress(row.name)) {
    unCompressModel.value.file = row.full
    unCompressModel.value.path = path.value
    unCompressModel.value.setPermission = isInSitesDir(path.value)
    unCompressModal.value = true
  } else {
    // 编辑器由 IndexView 承载
    window.$bus.emit('file:edit', row.full)
  }
}

const getFileIcon = (item: any) => {
  if (item.dir) {
    return 'mdi:folder'
  }
  return getIconByExt(getExt(item.name))
}

const getIconColor = (item: any) => {
  if (item.dir) {
    return themeVars.value.warningColor
  }
  return themeVars.value.textColor3
}

const isSelected = (item: any) => {
  return selectedSet.value.has(item.full)
}

const markedSet = computed(() => new Set(marked.value.map((m) => m.source)))

const isCut = (item: any) => {
  return markedType.value === 'move' && markedSet.value.has(item.full)
}

const toggleSelect = (item: any, event: MouseEvent) => {
  event.stopPropagation()
  if (event.ctrlKey || event.metaKey) {
    toggleCheckbox(item)
  } else if (event.shiftKey && selected.value.length > 0) {
    const lastSelected = selected.value[selected.value.length - 1]
    const lastIndex = data.value.findIndex((i: any) => i.full === lastSelected)
    const currentIndex = data.value.findIndex((i: any) => i.full === item.full)
    const start = Math.min(lastIndex, currentIndex)
    const end = Math.max(lastIndex, currentIndex)
    const newSelected = data.value.slice(start, end + 1).map((i: any) => i.full)
    selected.value = [...new Set([...selected.value, ...newSelected])]
  } else {
    selected.value = [item.full]
  }
}

let clickCount = 0
let clickTimer: ReturnType<typeof setTimeout> | null = null
let lastClickItem: any = null

const handleItemClick = (item: any, event: MouseEvent) => {
  if (lastClickItem !== item) {
    clickCount = 0
    if (clickTimer) {
      clearTimeout(clickTimer)
      clickTimer = null
    }
  }
  lastClickItem = item
  clickCount++

  if (clickCount >= 2) {
    clickCount = 0
    openFile(item)
  } else {
    toggleSelect(item, event)
    if (clickTimer) clearTimeout(clickTimer)
    clickTimer = setTimeout(() => {
      clickCount = 0
    }, 300)
  }
}

const handleContextMenu = (item: any, event: MouseEvent) => {
  event.preventDefault()
  showDropdown.value = false

  if (!selectedSet.value.has(item.full)) {
    selected.value = [item.full]
  }

  nextTick().then(() => {
    isEmptyContextMenu.value = false
    showDropdown.value = true
    selectedRow.value = item
    dropdownX.value = event.clientX
    dropdownY.value = event.clientY
  })
}

const handleEmptyContextMenu = (event: MouseEvent) => {
  const target = event.target as HTMLElement
  if (target.closest('.file-item')) return
  if (target.closest('.list-header')) return

  event.preventDefault()
  showDropdown.value = false

  selected.value = []

  nextTick().then(() => {
    isEmptyContextMenu.value = true
    showDropdown.value = true
    selectedRow.value = null
    dropdownX.value = event.clientX
    dropdownY.value = event.clientY
  })
}

const getSelectedItems = () => {
  const set = selectedSet.value
  return data.value.filter((item: any) => set.has(item.full))
}

const markFiles = (items: any[], type: 'copy' | 'move') => {
  markClipboard(
    items.map((item: any) => item.full),
    type,
  )
}

const openPermission = (items: any[]) => {
  selected.value = items.map((item: any) => item.full)
  permission.value = true
}

const openCompress = (items: any[]) => {
  selected.value = items.map((item: any) => item.full)
  compress.value = true
}

const openTerminal = (item: any) => {
  terminalPath.value = item.full
  terminalModal.value = true
}

watch(terminalModal, (show) => {
  if (!show) window.$bus.emit('file:refresh')
})

const openProperty = (item: any) => {
  propertyFileInfo.value = item as FileInfo
  propertyModal.value = true
}

const openRename = async (item: any) => {
  if (item.immutable && !(await confirmImmutable(item))) return
  startInlineRename(item)
}

// 不做删除确认，只确认 immutable
const doDelete = async (items: any[]) => {
  const paths = items.map((item: any) => item.full)
  if (items.length === 1 && items[0].immutable) {
    await confirmImmutable(items[0], () => deletePaths(paths))
  } else {
    await deletePaths(paths)
  }
}

// 无触发按钮的删除入口，请求放在确认框里
const deleteFiles = async (items: any[]) => {
  if (items.length > 1) {
    const hasImmutable = items.some((item: any) => item.immutable)
    if (hasImmutable) {
      window.$message.warning($gettext('Some files are immutable and cannot be deleted'))
      return
    }
  }
  const content =
    items.length === 1
      ? $gettext('Are you sure you want to delete %{ name }?', { name: items[0].name })
      : $gettext('Are you sure you want to delete %{count} items?', { count: items.length })
  // immutable 的请求放在第二个确认框，避免确认框叠加
  const immutable = items.length === 1 && items[0].immutable
  const ok = await confirmAction({
    title: $gettext('Warning'),
    content,
    positiveText: $gettext('Yes'),
    negativeText: $gettext('No'),
    onConfirm: immutable ? undefined : () => doDelete(items),
  })
  if (ok && immutable) await doDelete(items)
}

const copyPath = (item: any) => {
  copy2clipboard(item.full).then(() => {
    window.$message.success($gettext('Path copied to clipboard'))
  })
}

const handlePaste = () => doPaste(path.value)

// 发请求的动作须返回 Promise，用于显示加载态
const handleAction = (key: string, items: any[]) => {
  const item = items[0]
  switch (key) {
    case 'paste':
      return handlePaste()
    case 'new-file':
      startInlineCreate(false)
      break
    case 'new-folder':
      startInlineCreate(true)
      break
    case 'open':
      openFile(item)
      break
    case 'copy':
      markFiles(items, 'copy')
      break
    case 'move':
      markFiles(items, 'move')
      break
    case 'permission':
      openPermission(items)
      break
    case 'compress':
      openCompress(items)
      break
    case 'download':
      handleDownload(item)
      break
    case 'share':
      openShare(item)
      break
    case 'copy-path':
      copyPath(item)
      break
    case 'rename':
      openRename(item)
      break
    case 'terminal':
      openTerminal(item)
      break
    case 'favorite':
      return toggleFavorite(item.full)
    case 'protect':
      return handleProtect(item, !isProtected(item))
    case 'properties':
      openProperty(item)
      break
    case 'delete':
      return deleteFiles(items)
  }
}

// 无触发按钮的请求用列表遮罩反馈，遮罩不拦截键盘
const listActing = ref(false)

const withListMask = async (run: () => unknown) => {
  if (listActing.value) return
  const result = run()
  if (!result) return
  listActing.value = true
  try {
    await result
  } finally {
    listActing.value = false
  }
}

const handleSelect = (key: string) => {
  const items = isMultiSelect.value ? getSelectedItems() : [selectedRow.value]
  onCloseDropdown()
  // 删除与保护在确认框里显示加载态，不用遮罩
  if (key === 'delete' || key === 'protect') return handleAction(key, items)
  return withListMask(() => handleAction(key, items))
}

const onCloseDropdown = () => {
  selectedRow.value = null
  showDropdown.value = false
}

// 行内删除按钮已经过气泡确认，直接执行
const handleDeleteClick = (item: any) => doDelete([item])

// 按行记录「更多」菜单与手机下拉的加载态
const acting = reactive(new Set<string>())

const handleRowAction = async (key: string, item: any) => {
  const result = handleAction(key, [item])
  if (!result) return
  acting.add(item.full)
  try {
    await result
  } finally {
    acting.delete(item.full)
  }
}

// n-popselect 的选项用 value 而不是 key
const getMoreOptions = (item: any) =>
  pickItemOptions(item, moreKeys).map((o) => ({ label: o.label as string, value: o.key as string }))

const handleDownload = (item: any) => {
  window.open('/api/file/download?path=' + encodeURIComponent(item.full))
}

// 手机操作列的下拉菜单
const getRowMenuOptions = (item: any): DropdownOption[] => {
  const primary = ['open', item.dir ? 'compress' : 'download', 'rename', 'delete']
  return [
    ...pickItemOptions(item, primary),
    { type: 'divider', key: 'divider' },
    ...pickItemOptions(
      item,
      moreKeys.filter((key) => !primary.includes(key)),
    ),
  ]
}

const getSelectedIndex = () => {
  if (selected.value.length === 0) return -1
  const lastSelected = selected.value[selected.value.length - 1]
  return data.value.findIndex((item: any) => item.full === lastSelected)
}

const getGridColumns = () => {
  const container = gridContainerRef.value
  if (!container || fileStore.viewType !== 'grid') return 1
  const containerWidth = container.clientWidth - 32 // 减去 padding
  const itemMinWidth = 100 + 16 // 对应 minmax(100px, 1fr) 加 gap
  return Math.floor(containerWidth / itemMinWidth) || 1
}

const navigateToIndex = (index: number, addToSelection = false) => {
  if (index < 0 || index >= data.value.length) return
  const item = data.value[index]
  if (addToSelection) {
    if (!selectedSet.value.has(item.full)) {
      selected.value = [...selected.value, item.full]
    }
  } else {
    selected.value = [item.full]
  }
  const container = gridContainerRef.value
  if (container) {
    const itemEl = container.querySelector(`[data-path="${CSS.escape(item.full)}"]`)
    if (itemEl) {
      itemEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }
}

const goToParentDir = () => {
  if (path.value === '/') return
  path.value = path.value.substring(0, path.value.lastIndexOf('/')) || '/'
}

const handleKeyDown = (event: KeyboardEvent) => {
  if (hasOpenWindow.value) {
    return
  }

  // 避免弹窗内的 Ctrl+C 被接管为标记复制文件
  if (document.querySelector('.n-modal-mask, .n-drawer-mask')) {
    return
  }

  const target = event.target as HTMLElement
  if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
    return
  }

  const isCtrlOrCmd = event.ctrlKey || event.metaKey

  if (isCtrlOrCmd) {
    switch (event.key.toLowerCase()) {
      case 'a':
        event.preventDefault()
        selected.value = data.value.map((item: any) => item.full)
        break
      case 'c':
        if (selected.value.length > 0) {
          event.preventDefault()
          markFiles(getSelectedItems(), 'copy')
        }
        break
      case 'x':
        if (selected.value.length > 0) {
          event.preventDefault()
          markFiles(getSelectedItems(), 'move')
        }
        break
      case 'v':
        if (marked.value.length > 0) {
          event.preventDefault()
          withListMask(handlePaste)
        }
        break
      case 't':
        event.preventDefault()
        fileStore.createTab()
        break
      case 'w':
        event.preventDefault()
        fileStore.closeTab(props.tabId)
        break
    }
  } else {
    const currentIndex = getSelectedIndex()
    const columns = getGridColumns()

    switch (event.key) {
      case 'ArrowUp':
        event.preventDefault()
        if (fileStore.viewType === 'grid') {
          navigateToIndex(currentIndex - columns, event.shiftKey)
        } else {
          navigateToIndex(currentIndex - 1, event.shiftKey)
        }
        break
      case 'ArrowDown':
        event.preventDefault()
        if (fileStore.viewType === 'grid') {
          navigateToIndex(currentIndex + columns, event.shiftKey)
        } else {
          navigateToIndex(currentIndex + 1, event.shiftKey)
        }
        break
      case 'ArrowLeft':
        event.preventDefault()
        if (fileStore.viewType === 'grid') {
          navigateToIndex(currentIndex - 1, event.shiftKey)
        }
        break
      case 'ArrowRight':
        event.preventDefault()
        if (fileStore.viewType === 'grid') {
          navigateToIndex(currentIndex + 1, event.shiftKey)
        }
        break
      case 'Home':
        event.preventDefault()
        navigateToIndex(0, event.shiftKey)
        break
      case 'End':
        event.preventDefault()
        navigateToIndex(data.value.length - 1, event.shiftKey)
        break
      case 'F2':
        if (selected.value.length === 1) {
          event.preventDefault()
          const item = data.value.find((item: any) => item.full === selected.value[0])
          if (item) {
            openRename(item)
          }
        }
        break
      case 'Backspace':
        event.preventDefault()
        goToParentDir()
        break
      case 'Delete':
        // 确认框打开期间已被上方的弹窗判断拦截
        if (selected.value.length > 0 && !listActing.value && !pasting.value) {
          event.preventDefault()
          deleteFiles(getSelectedItems())
        }
        break
      case 'Escape':
        event.preventDefault()
        selected.value = []
        break
      case 'Enter':
        if (selected.value.length === 1) {
          event.preventDefault()
          const item = data.value.find((item: any) => item.full === selected.value[0])
          if (item) {
            openFile(item)
          }
        }
        break
    }
  }
}

const handleUnCompress = async () => {
  if (
    !unCompressModel.value.path.startsWith('/') ||
    !checkPath(unCompressModel.value.path.slice(1))
  ) {
    window.$message.error($gettext('Invalid path'))
    return
  }
  const data = await file.unCompress(
    unCompressModel.value.file,
    unCompressModel.value.path,
    unCompressModel.value.setPermission,
  )
  unCompressModal.value = false
  taskQueue.add(data)
}

const { loading, data, page, pageSize, refresh, reload, pagination } = usePagedTable(
  (page, pageSize) =>
    file.list(
      path.value,
      keyword.value,
      sub.value,
      sort.value,
      page,
      pageSize,
      !fileStore.showHidden,
    ),
  {
    initialPageSize: 100,
    pageSizes: [100, 200, 500, 1000],
  },
)

// 剔除失效项，避免表头复选框误显示部分勾选
watch(data, (list) => {
  refreshProtected(list)
  const dataSet = new Set(list.map((item: any) => item.full))
  if (selected.value.length > 0) {
    const filtered = selected.value.filter((p: any) => dataSet.has(p))
    if (filtered.length !== selected.value.length) {
      selected.value = filtered
    }
  }
  for (const key of sizeCache.value.keys()) {
    if (!dataSet.has(key)) sizeCache.value.delete(key)
  }
  for (const key of sizeLoading.value.keys()) {
    if (!dataSet.has(key)) sizeLoading.value.delete(key)
  }
})

const handleFileSearch = () => {
  selected.value = []
  nextTick(() => {
    reload()
  })
  fileStore.pushHistory(props.tabId, path.value)
}

const addKeyListener = () => document.addEventListener('keydown', handleKeyDown)
const removeKeyListener = () => document.removeEventListener('keydown', handleKeyDown)

onActivated(addKeyListener)
onDeactivated(removeKeyListener)

onMounted(() => {
  refreshShares()

  // 首次加载由 usePagedTable 发起
  watch(path, () => {
    selected.value = []
    sizeCache.value.clear()
    sizeLoading.value.clear()
    nextTick(() => {
      reload()
    })
  })

  watch([sort, () => fileStore.showHidden], () => {
    nextTick(() => {
      reload()
    })
  })

  addKeyListener()
})

useBus('file:search', handleFileSearch)
useBus('file:refresh', refresh)
useBus('file:inline-create', startInlineCreate)

onUnmounted(() => {
  if (clickTimer) {
    clearTimeout(clickTimer)
    clickTimer = null
  }

  removeKeyListener()
})
</script>

<template>
  <div class="flex flex-col flex-1 gap-1 min-h-0" :style="themeStyles">
    <n-spin
      :show="loading || listActing || inlineSubmitting || pasting"
      class="flex flex-col flex-1 min-h-0"
    >
      <!-- 切换视图时整块重建 -->
      <div
        :key="fileStore.viewType"
        ref="gridContainerRef"
        class="file-container"
        :class="{
          'grid-mode': fileStore.viewType === 'grid',
          'list-mode': fileStore.viewType === 'list',
          'is-mobile': isMobile,
        }"
        @mousedown="onSelectionStart"
        @contextmenu="handleEmptyContextMenu"
      >
        <div v-show="isSelecting" ref="selectionBoxEl" class="selection-box" />

        <div v-if="fileStore.viewType === 'list'" class="list-header">
          <div class="list-col col-checkbox">
            <n-checkbox
              :checked="isAllSelected"
              :indeterminate="isIndeterminate"
              @update:checked="toggleSelectAll"
              @click.stop
            />
          </div>
          <div
            class="list-col col-name hover:text-primary cursor-pointer select-none"
            @click="handleSort('name')"
          >
            {{ $gettext('Name') }}
            <the-icon :icon="getSortIcon('name')" :size="16" class="align-middle opacity-50" />
          </div>
          <div
            class="list-col col-size hover:text-primary cursor-pointer select-none"
            @click="handleSort('size')"
          >
            {{ $gettext('Size') }}
            <the-icon :icon="getSortIcon('size')" :size="16" class="align-middle opacity-50" />
          </div>
          <div class="list-col col-mode">{{ $gettext('Permission') }}</div>
          <div class="list-col col-owner">{{ $gettext('Owner / Group') }}</div>
          <div
            class="list-col col-modify hover:text-primary cursor-pointer select-none"
            @click="handleSort('modify')"
          >
            {{ $gettext('Modification Time') }}
            <the-icon :icon="getSortIcon('modify')" :size="16" class="align-middle opacity-50" />
          </div>
          <div class="list-col col-actions">{{ $gettext('Actions') }}</div>
        </div>

        <div v-if="inlineCreateActive" class="file-item inline-create-item">
          <template v-if="fileStore.viewType === 'grid'">
            <div class="icon-wrapper">
              <the-icon
                :icon="inlineCreateIsDir ? 'mdi:folder' : 'mdi:file-document-outline'"
                :size="48"
                :color="inlineCreateIsDir ? themeVars.warningColor : themeVars.textColor3"
              />
            </div>
            <input
              :ref="setInlineCreateRef"
              v-model="inlineCreateName"
              class="inline-rename-input"
              :placeholder="inlineCreateIsDir ? $gettext('Folder name') : $gettext('File name')"
              :readonly="inlineSubmitting"
              @blur="submitInlineCreate"
              @keydown="handleInlineCreateKeydown"
              @click.stop
            />
          </template>
          <template v-else>
            <div class="list-col col-checkbox">
              <n-checkbox disabled />
            </div>
            <div class="list-col col-name">
              <the-icon
                :icon="inlineCreateIsDir ? 'mdi:folder' : 'mdi:file-document-outline'"
                :size="20"
                :color="inlineCreateIsDir ? themeVars.warningColor : themeVars.textColor3"
              />
              <input
                :ref="setInlineCreateRef"
                v-model="inlineCreateName"
                class="inline-rename-input list-mode"
                :placeholder="inlineCreateIsDir ? $gettext('Folder name') : $gettext('File name')"
                :readonly="inlineSubmitting"
                @blur="submitInlineCreate"
                @keydown="handleInlineCreateKeydown"
                @click.stop
              />
            </div>
            <div class="list-col col-size">-</div>
            <div class="list-col col-mode">-</div>
            <div class="list-col col-owner">-</div>
            <div class="list-col col-modify">-</div>
            <div class="list-col col-actions">-</div>
          </template>
        </div>

        <div
          v-for="item in data"
          :key="item.full"
          class="file-item"
          :class="{ selected: isSelected(item), cut: isCut(item) }"
          :data-path="item.full"
          @click="handleItemClick(item, $event)"
          @contextmenu="handleContextMenu(item, $event)"
        >
          <template v-if="fileStore.viewType === 'grid'">
            <div class="icon-wrapper">
              <the-icon :icon="getFileIcon(item)" :size="48" :color="getIconColor(item)" />
              <the-icon
                v-if="isProtected(item)"
                icon="mdi:shield-lock"
                :size="16"
                class="lock-icon text-success"
              />
              <the-icon v-else-if="item.immutable" icon="mdi:lock" :size="16" class="lock-icon" />
              <the-icon
                v-if="isShared(item)"
                icon="mdi:share-variant"
                :size="16"
                class="share-icon text-info"
              />
            </div>
            <input
              v-if="inlineRenameItem?.full === item.full"
              :ref="setInlineRenameRef"
              v-model="inlineRenameName"
              class="inline-rename-input"
              :readonly="inlineSubmitting"
              @blur="submitInlineRename"
              @keydown="handleInlineRenameKeydown"
              @click.stop
            />
            <span v-else class="text-center max-w-full">
              <n-ellipsis
                :line-clamp="2"
                class="text-xs leading-normal break-all"
                :tooltip="{ width: 300 }"
              >
                {{ item.name }}
              </n-ellipsis>
            </span>
          </template>

          <template v-else>
            <div class="list-col col-checkbox" @click.stop="toggleCheckbox(item)">
              <n-checkbox
                :checked="isSelected(item)"
                @update:checked="toggleCheckbox(item)"
                @click.stop
              />
            </div>
            <div class="list-col col-name">
              <the-icon :icon="getFileIcon(item)" :size="20" :color="getIconColor(item)" />
              <input
                v-if="inlineRenameItem?.full === item.full"
                :ref="setInlineRenameRef"
                v-model="inlineRenameName"
                class="inline-rename-input list-mode"
                :readonly="inlineSubmitting"
                @blur="submitInlineRename"
                @keydown="handleInlineRenameKeydown"
                @click.stop
              />
              <n-ellipsis v-else class="flex-1 overflow-hidden" :tooltip="{ width: 300 }">
                {{ item.symlink ? item.name + ' -> ' + item.link : item.name }}
              </n-ellipsis>
              <the-icon
                v-if="isProtected(item)"
                icon="mdi:shield-lock"
                :size="14"
                class="text-success ml-1 shrink-0"
              />
              <the-icon
                v-else-if="item.immutable"
                icon="mdi:lock"
                :size="14"
                class="text-warning ml-1 shrink-0"
              />
              <the-icon
                v-if="isShared(item)"
                icon="mdi:share-variant"
                :size="14"
                class="text-info ml-1 shrink-0"
              />
            </div>
            <div class="list-col col-size">
              <n-tag v-if="!item.dir" type="info" size="small" :bordered="false">{{
                item.size
              }}</n-tag>
              <span
                v-else
                class="text-primary text-xs cursor-pointer hover:opacity-80"
                @click.stop="calculateDirSize(item.full)"
              >
                <n-spin v-if="sizeLoading.get(item.full)" />
                <template v-else>{{ sizeCache.get(item.full) || $gettext('Calculate') }}</template>
              </span>
            </div>
            <div class="list-col col-mode">
              <n-tag
                type="success"
                size="small"
                :bordered="false"
                class="cursor-pointer hover:opacity-80"
                @click.stop="openPermissionModal(item)"
              >
                {{ item.mode }}
              </n-tag>
            </div>
            <div class="list-col col-owner">
              <span class="cursor-pointer hover:opacity-80" @click.stop="openPermissionModal(item)">
                <n-tag type="primary" size="small" :bordered="false">{{ item.owner }}</n-tag>
                /
                <n-tag type="primary" size="small" :bordered="false">{{ item.group }}</n-tag>
              </span>
            </div>
            <div class="list-col col-modify">
              <n-tag type="warning" size="small" :bordered="false">{{ item.modify }}</n-tag>
            </div>
            <div class="list-col col-actions">
              <n-dropdown
                v-if="isMobile"
                trigger="click"
                :options="getRowMenuOptions(item)"
                :disabled="acting.has(item.full)"
                @select="(key: string) => handleRowAction(key, item)"
              >
                <app-button
                  size="small"
                  quaternary
                  circle
                  :loading="acting.has(item.full)"
                  @click.stop
                >
                  <template #icon>
                    <the-icon icon="mdi:dots-vertical" :size="18" />
                  </template>
                </app-button>
              </n-dropdown>
              <n-flex v-else :size="4">
                <template v-if="item.dir">
                  <n-button
                    size="tiny"
                    type="success"
                    tertiary
                    @click.stop="handleAction('open', [item])"
                  >
                    {{ $gettext('Open') }}
                  </n-button>
                  <n-button
                    size="tiny"
                    type="primary"
                    tertiary
                    @click.stop="handleAction('compress', [item])"
                  >
                    {{ $gettext('Compress') }}
                  </n-button>
                </template>
                <template v-else>
                  <n-button
                    size="tiny"
                    type="primary"
                    tertiary
                    @click.stop="handleAction('open', [item])"
                  >
                    {{ openLabel(item) }}
                  </n-button>
                  <n-button
                    size="tiny"
                    type="info"
                    tertiary
                    @click.stop="handleAction('download', [item])"
                  >
                    {{ $gettext('Download') }}
                  </n-button>
                </template>
                <n-button
                  size="tiny"
                  type="warning"
                  tertiary
                  @click.stop="handleAction('rename', [item])"
                >
                  {{ $gettext('Rename') }}
                </n-button>
                <ConfirmDialog
                  type="delete"
                  :content="
                    $gettext('Are you sure you want to delete %{ name }?', { name: item.name })
                  "
                  @confirm="handleDeleteClick(item)"
                >
                  <template #trigger>
                    <app-button size="tiny" type="error" tertiary @click.stop>
                      {{ $gettext('Delete') }}
                    </app-button>
                  </template>
                </ConfirmDialog>
                <n-popselect
                  :options="getMoreOptions(item)"
                  trigger="click"
                  :disabled="acting.has(item.full)"
                  @update:value="(key: string) => handleRowAction(key, item)"
                >
                  <app-button size="tiny" tertiary :loading="acting.has(item.full)" @click.stop>
                    {{ $gettext('More') }}
                  </app-button>
                </n-popselect>
              </n-flex>
            </div>
          </template>
        </div>

        <div v-if="data.length === 0 && !loading" class="empty-state">
          <the-icon icon="mdi:folder-open-outline" :size="64" class="opacity-30" />
          <p>{{ $gettext('No files') }}</p>
        </div>
      </div>
    </n-spin>

    <n-flex justify="space-between" align="center" class="py-2">
      <div class="flex gap-2 items-center">
        <template v-if="selected.length > 0">
          <n-tag type="primary" size="small">
            {{ $gettext('%{count} item(s) selected', { count: selected.length }) }}
          </n-tag>
          <n-button size="tiny" quaternary @click="selected = []">
            {{ $gettext('Clear') }}
          </n-button>
        </template>
        <template v-else>
          <span class="text-13px text-text-tertiary">{{
            $gettext('%{count} item(s)', { count: data.length })
          }}</span>
        </template>
      </div>
      <n-pagination v-model:page="page" v-model:page-size="pageSize" v-bind="pagination" />
    </n-flex>
  </div>

  <n-dropdown
    placement="bottom-start"
    trigger="manual"
    :x="dropdownX"
    :y="dropdownY"
    :options="options"
    :show="showDropdown"
    :on-clickoutside="onCloseDropdown"
    @select="handleSelect"
  />

  <preview-modal v-model:show="previewModal" v-model:path="currentFile" />
  <app-modal
    v-model:show="unCompressModal"
    :title="$gettext('Uncompress - %{ file }', { file: unCompressModel.file })"
  >
    <n-flex vertical>
      <n-form>
        <n-form-item :label="$gettext('Uncompress to')">
          <n-input v-model:value="unCompressModel.path" />
        </n-form-item>
        <n-form-item :show-label="false">
          <n-checkbox v-model:checked="unCompressModel.setPermission">
            {{ $gettext('Set www permissions after uncompressing') }}
          </n-checkbox>
        </n-form-item>
      </n-form>
      <app-button type="primary" @click="handleUnCompress">{{ $gettext('Uncompress') }}</app-button>
    </n-flex>
  </app-modal>
  <property-modal v-model:show="propertyModal" v-model:file-info="propertyFileInfo" />
  <share-modal v-model:show="shareModal" v-model:path="shareFile" @refresh="refreshShares" />
  <pty-terminal-modal
    v-model:show="terminalModal"
    :title="$gettext('Terminal - %{ path }', { path: terminalPath })"
    :command="`cd '${terminalPath}' && exec bash -l`"
  />
</template>

<style scoped lang="scss">
.file-container {
  position: relative;
  flex: 1;
  overflow: auto;
  background: var(--card-color);
  border-radius: 3px;
  border: 1px solid var(--border-color);
  user-select: none;

  &.grid-mode {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(100px, 1fr));
    align-content: start;
    gap: 16px;
    padding: 16px;
    border: none;

    .file-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 12px 8px;
      border-radius: 4px;
      cursor: pointer;
      transition:
        background-color 0.1s ease,
        border-color 0.1s ease;
      border: 1px solid transparent;

      &:hover {
        background: var(--hover-bg);
        border-color: var(--hover-border);
      }

      &.selected {
        background: var(--primary-color-hover);
        border-color: var(--primary-color-border);
      }

      &.selected:hover {
        background: var(--primary-color-hover-deep);
        border-color: var(--primary-color-border-deep);
      }

      &.cut {
        opacity: 0.5;
      }
    }
  }

  &.list-mode {
    display: flex;
    flex-direction: column;

    .list-header {
      display: flex;
      align-items: center;
      padding: 8px 16px 8px 8px;
      background: var(--card-color);
      border-bottom: 1px solid var(--border-color);
      font-weight: 500;
      font-size: 13px;
      position: sticky;
      top: 0;
      z-index: 10;
    }

    .file-item {
      display: flex;
      align-items: center;
      padding: 6px 16px 6px 8px;
      border-bottom: 1px solid var(--border-color);
      cursor: pointer;
      transition: background-color 0.1s ease;

      &:hover {
        background: var(--hover-bg);
      }

      &.selected {
        background: var(--primary-color-hover);
      }

      &.selected:hover {
        background: var(--primary-color-hover-deep);
      }

      &.cut {
        opacity: 0.5;
      }

      // 勾选格覆盖行的 padding，扩大点击区域
      .col-checkbox {
        align-self: stretch;
        box-sizing: content-box;
        margin: -6px 0 -6px -8px;
        padding-left: 8px;
      }
    }
  }
}

.list-col {
  display: flex;
  align-items: center;
  gap: 8px;

  &.col-checkbox {
    width: 24px;
    flex-shrink: 0;
    justify-content: center;
  }

  &.col-name {
    flex: 1;
    min-width: 200px;
    overflow: hidden;
  }

  &.col-size {
    width: 140px;
  }

  &.col-mode {
    width: 120px;
  }

  &.col-owner {
    width: 200px;
  }

  &.col-modify {
    width: 200px;
  }

  &.col-actions {
    width: 240px;
    flex-shrink: 0;
  }
}

// 不能用 hidden 工具类，会被 scoped 样式覆盖
.file-container.is-mobile .list-col {
  &.col-size,
  &.col-mode,
  &.col-owner,
  &.col-modify {
    display: none;
  }

  &.col-name {
    min-width: 0;
  }

  &.col-actions {
    width: auto;
    justify-content: flex-end;
  }
}
.selection-box {
  position: absolute;
  border: 1px solid var(--selection-border);
  background: var(--selection-bg);
  pointer-events: none;
  z-index: 100;
}

.icon-wrapper {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 56px;
  height: 56px;
  margin-bottom: 8px;
}

.lock-icon {
  position: absolute;
  bottom: 0;
  right: 0;
  color: var(--warning-color);
}

.share-icon {
  position: absolute;
  bottom: 0;
  left: 0;
}

.inline-rename-input {
  width: 100%;
  max-width: 100%;
  padding: 2px 6px;
  font-size: 12px;
  line-height: 1.4;
  border: 1px solid var(--primary-color);
  border-radius: 3px;
  background: var(--card-color);
  color: var(--text-color);
  outline: none;
  text-align: center;
  box-sizing: border-box;

  &:focus {
    box-shadow: 0 0 0 2px var(--primary-color-hover);
  }

  &.list-mode {
    flex: 1;
    width: auto;
    margin-right: 8px;
    text-align: left;
    font-size: 14px;
    padding: 2px 8px;
  }
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 48px;
  color: var(--text-color-3);

  .grid-mode & {
    grid-column: 1 / -1;
  }

  .list-mode & {
    flex: 1;
  }
}

:deep(.n-spin-content) {
  height: 100%;
  display: flex;
  flex-direction: column;
}
</style>
