// 文件列表的鼠标框选，按 data-path 识别项目
export function useBoxSelection(
  container: Ref<HTMLElement | null>,
  selected: Ref<readonly string[], string[]>,
  selectedSet: Readonly<Ref<Set<string>>>,
) {
  const isSelecting = ref(false)
  const selectionBoxEl = ref<HTMLElement | null>(null)

  // 坐标不用响应式，避免 mousemove 触发重渲染
  let selStartX = 0
  let selStartY = 0
  let selEndX = 0
  let selEndY = 0

  // 框选期间缓存 item 位置，避免每帧查询 DOM
  let cachedItemRects: {
    path: string
    left: number
    top: number
    right: number
    bottom: number
  }[] = []
  let cachedContainerRect: DOMRect | null = null

  // 按住 Ctrl/Cmd 开始框选时保留的已有选中项
  let baseSelected: readonly string[] = []

  // 直接操作 DOM，避免响应式开销
  const updateSelectionBoxDOM = () => {
    const el = selectionBoxEl.value
    if (!el) return
    const left = Math.min(selStartX, selEndX)
    const top = Math.min(selStartY, selEndY)
    const width = Math.abs(selEndX - selStartX)
    const height = Math.abs(selEndY - selStartY)
    el.style.left = left + 'px'
    el.style.top = top + 'px'
    el.style.width = width + 'px'
    el.style.height = height + 'px'
  }

  const updateSelectionFromBox = () => {
    if (cachedItemRects.length === 0) return

    const left = Math.min(selStartX, selEndX)
    const top = Math.min(selStartY, selEndY)
    const right = Math.max(selStartX, selEndX)
    const bottom = Math.max(selStartY, selEndY)

    const baseSet = new Set(baseSelected)
    const newSelected = [...baseSelected]
    for (const item of cachedItemRects) {
      if (
        !baseSet.has(item.path) &&
        item.right >= left &&
        item.left <= right &&
        item.bottom >= top &&
        item.top <= bottom
      ) {
        newSelected.push(item.path)
      }
    }

    // 集合未变时不赋值，避免触发响应式更新
    const currentSet = selectedSet.value
    if (newSelected.length !== currentSet.size || newSelected.some((v) => !currentSet.has(v))) {
      selected.value = newSelected
    }
  }

  const onSelectionStart = (event: MouseEvent) => {
    if (event.button !== 0) return
    const target = event.target as HTMLElement
    if (target.closest('.file-item')) return
    if (target.closest('.list-header')) return

    const el = container.value
    if (!el) return

    isSelecting.value = true
    const rect = el.getBoundingClientRect()
    cachedContainerRect = rect
    selStartX = event.clientX - rect.left + el.scrollLeft
    selStartY = event.clientY - rect.top + el.scrollTop
    selEndX = selStartX
    selEndY = selStartY

    const items = el.querySelectorAll('.file-item')
    const scrollLeft = el.scrollLeft
    const scrollTop = el.scrollTop
    cachedItemRects = []
    items.forEach((item) => {
      const fullPath = item.getAttribute('data-path')
      if (fullPath) {
        const itemRect = item.getBoundingClientRect()
        cachedItemRects.push({
          path: fullPath,
          left: itemRect.left - rect.left + scrollLeft,
          top: itemRect.top - rect.top + scrollTop,
          right: itemRect.right - rect.left + scrollLeft,
          bottom: itemRect.bottom - rect.top + scrollTop,
        })
      }
    })

    updateSelectionBoxDOM()

    baseSelected = event.ctrlKey || event.metaKey ? [...selected.value] : []
    if (baseSelected.length === 0) {
      selected.value = []
    }
  }

  let selectionRafId: number | null = null
  const onSelectionMove = (event: MouseEvent) => {
    if (!isSelecting.value) return

    const el = container.value
    if (!el || !cachedContainerRect) return

    selEndX = event.clientX - cachedContainerRect.left + el.scrollLeft
    selEndY = event.clientY - cachedContainerRect.top + el.scrollTop

    updateSelectionBoxDOM()

    if (selectionRafId === null) {
      selectionRafId = requestAnimationFrame(() => {
        updateSelectionFromBox()
        selectionRafId = null
      })
    }
  }

  const onSelectionEnd = () => {
    if (!isSelecting.value) return
    // 补做被取消的 rAF 检测
    updateSelectionFromBox()
    isSelecting.value = false
    cachedItemRects = []
    cachedContainerRect = null
    if (selectionRafId !== null) {
      cancelAnimationFrame(selectionRafId)
      selectionRafId = null
    }
  }

  // 拖动可能移出容器，监听挂在 document 上
  const addListeners = () => {
    document.addEventListener('mousemove', onSelectionMove)
    document.addEventListener('mouseup', onSelectionEnd)
  }
  const removeListeners = () => {
    document.removeEventListener('mousemove', onSelectionMove)
    document.removeEventListener('mouseup', onSelectionEnd)
  }
  onMounted(addListeners)
  onActivated(addListeners)
  onDeactivated(removeListeners)
  onUnmounted(removeListeners)

  return { isSelecting, selectionBoxEl, onSelectionStart }
}
