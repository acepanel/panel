<script setup lang="ts">
import { useThemeVars } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import { useThemeStore } from '@/stores'

import { useWindowStack } from './composables/useWindowStack'

const { $gettext } = useGettext()
const themeVars = useThemeVars()
const themeStore = useThemeStore()

const props = withDefaults(
  defineProps<{
    title?: string
    minWidth?: number
    minHeight?: number
    defaultWidth?: number
    defaultHeight?: number
    beforeClose?: () => Promise<boolean> | boolean // 返回 false 取消关闭
    closeOnOverlay?: boolean // 点击遮罩层时最小化而非关闭
  }>(),
  {
    title: '',
    minWidth: 400,
    minHeight: 300,
    defaultWidth: 800,
    defaultHeight: 600,
    closeOnOverlay: true,
  },
)

const show = defineModel<boolean>('show', { default: false })
const minimized = defineModel<boolean>('minimized', { default: false })

const { zIndex, dock } = useWindowStack(computed(() => show.value && !minimized.value))

const isMaximized = ref(false)
// 最大化或手机全屏时禁止拖拽和缩放
const locked = computed(() => isMaximized.value || themeStore.isMobile)

const position = ref({ x: 0, y: 0 })
const size = ref({ width: props.defaultWidth, height: props.defaultHeight })

const beforeMaximize = ref({ x: 0, y: 0, width: 0, height: 0 })

const isDragging = ref(false)
const dragStart = ref({ x: 0, y: 0 })

const isResizing = ref(false)
const resizeDirection = ref('')
const resizeStart = ref({ x: 0, y: 0, width: 0, height: 0, posX: 0, posY: 0 })

const windowStyle = computed(() => ({
  ...(themeStore.isMobile
    ? { left: '0', top: '0', width: '100%', height: '100%' }
    : {
        left: position.value.x + 'px',
        top: position.value.y + 'px',
        width: size.value.width + 'px',
        height: size.value.height + 'px',
      }),
  zIndex: zIndex.value,
  background: themeVars.value.cardColor,
  '--border-color': themeVars.value.borderColor,
  '--text-color-1': themeVars.value.textColor1,
  '--text-color-2': themeVars.value.textColor2,
  '--text-color-3': themeVars.value.textColor3,
  '--hover-color': themeVars.value.buttonColor2Hover,
  '--primary-color': themeVars.value.primaryColor,
  '--border-radius': themeVars.value.borderRadius,
}))

// 尺寸不超过视口，保证标题栏按钮可见
function initPosition() {
  const width = Math.min(props.defaultWidth, window.innerWidth)
  const height = Math.min(props.defaultHeight, window.innerHeight)
  size.value = { width, height }
  position.value = {
    x: (window.innerWidth - width) / 2,
    y: (window.innerHeight - height) / 2,
  }
}

function startDrag(e: MouseEvent) {
  if (locked.value) return
  isDragging.value = true
  dragStart.value = {
    x: e.clientX - position.value.x,
    y: e.clientY - position.value.y,
  }
  document.addEventListener('mousemove', onDrag)
  document.addEventListener('mouseup', stopDrag)
}

function onDrag(e: MouseEvent) {
  if (!isDragging.value) return
  position.value = {
    x: Math.max(0, Math.min(window.innerWidth - size.value.width, e.clientX - dragStart.value.x)),
    y: Math.max(0, Math.min(window.innerHeight - size.value.height, e.clientY - dragStart.value.y)),
  }
}

function stopDrag() {
  isDragging.value = false
  document.removeEventListener('mousemove', onDrag)
  document.removeEventListener('mouseup', stopDrag)
}

function startResize(e: MouseEvent, direction: string) {
  if (locked.value) return
  e.preventDefault()
  e.stopPropagation()
  isResizing.value = true
  resizeDirection.value = direction
  resizeStart.value = {
    x: e.clientX,
    y: e.clientY,
    width: size.value.width,
    height: size.value.height,
    posX: position.value.x,
    posY: position.value.y,
  }
  document.addEventListener('mousemove', onResize)
  document.addEventListener('mouseup', stopResize)
}

function onResize(e: MouseEvent) {
  if (!isResizing.value) return

  const deltaX = e.clientX - resizeStart.value.x
  const deltaY = e.clientY - resizeStart.value.y
  const dir = resizeDirection.value

  let newWidth = resizeStart.value.width
  let newHeight = resizeStart.value.height
  let newX = resizeStart.value.posX
  let newY = resizeStart.value.posY

  if (dir.includes('e')) {
    newWidth = Math.max(props.minWidth, resizeStart.value.width + deltaX)
  }
  if (dir.includes('w')) {
    const maxDelta = resizeStart.value.width - props.minWidth
    const actualDelta = Math.min(deltaX, maxDelta)
    newWidth = resizeStart.value.width - actualDelta
    newX = resizeStart.value.posX + actualDelta
  }
  if (dir.includes('s')) {
    newHeight = Math.max(props.minHeight, resizeStart.value.height + deltaY)
  }
  if (dir.includes('n')) {
    const maxDelta = resizeStart.value.height - props.minHeight
    const actualDelta = Math.min(deltaY, maxDelta)
    newHeight = resizeStart.value.height - actualDelta
    newY = resizeStart.value.posY + actualDelta
  }

  newX = Math.max(0, newX)
  newY = Math.max(0, newY)
  newWidth = Math.min(newWidth, window.innerWidth - newX)
  newHeight = Math.min(newHeight, window.innerHeight - newY)

  size.value = { width: newWidth, height: newHeight }
  position.value = { x: newX, y: newY }
}

function stopResize() {
  isResizing.value = false
  document.removeEventListener('mousemove', onResize)
  document.removeEventListener('mouseup', stopResize)
}

function toggleMaximize() {
  if (minimized.value) {
    minimized.value = false
    return
  }

  if (isMaximized.value) {
    position.value = { x: beforeMaximize.value.x, y: beforeMaximize.value.y }
    size.value = { width: beforeMaximize.value.width, height: beforeMaximize.value.height }
    isMaximized.value = false
  } else {
    beforeMaximize.value = {
      x: position.value.x,
      y: position.value.y,
      width: size.value.width,
      height: size.value.height,
    }
    position.value = { x: 0, y: 0 }
    size.value = { width: window.innerWidth, height: window.innerHeight }
    isMaximized.value = true
  }
}

function minimize() {
  minimized.value = true
}

function restore() {
  minimized.value = false
}

function handleOverlayClick() {
  if (props.closeOnOverlay) {
    minimize()
  }
}

async function close() {
  if (props.beforeClose) {
    const result = await props.beforeClose()
    if (!result) return
  }
  show.value = false
}

function onTitleDoubleClick() {
  if (themeStore.isMobile) return
  toggleMaximize()
}

watch(show, (newShow) => {
  if (newShow) {
    minimized.value = false
    isMaximized.value = false
    initPosition()
  }
})

// 推迟到动画帧，等调用方随视口计算的默认尺寸更新完
watch(
  () => themeStore.isMobile,
  (mobile) => {
    if (mobile) return
    requestAnimationFrame(() => (isMaximized.value ? handleWindowResize() : initPosition()))
  },
)

// 视口变化后把窗口收回视口内
function handleWindowResize() {
  if (themeStore.isMobile) return
  if (isMaximized.value) {
    size.value = { width: window.innerWidth, height: window.innerHeight }
    return
  }
  const width = Math.min(size.value.width, window.innerWidth)
  const height = Math.min(size.value.height, window.innerHeight)
  size.value = { width, height }
  position.value = {
    x: Math.min(position.value.x, window.innerWidth - width),
    y: Math.min(position.value.y, window.innerHeight - height),
  }
}

onMounted(() => {
  // show 可能由持久化恢复，不会触发 watch
  if (show.value) initPosition()
  window.addEventListener('resize', handleWindowResize)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleWindowResize)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-if="show && !minimized"
        class="draggable-window-overlay"
        :style="{ zIndex: zIndex - 1 }"
        @click="handleOverlayClick"
      />
    </Transition>

    <!-- 最小化时仅隐藏不销毁，保留内部组件状态 -->
    <Transition name="window">
      <div
        v-if="show"
        v-show="!minimized"
        class="draggable-window"
        :class="{ maximized: locked, dragging: isDragging, resizing: isResizing }"
        :style="windowStyle"
      >
        <div class="draggable-window-header" @mousedown="startDrag" @dblclick="onTitleDoubleClick">
          <span class="draggable-window-title">{{ title }}</span>
          <div class="draggable-window-controls">
            <button
              class="control-btn minimize"
              @click.stop="minimize"
              :title="$gettext('Minimize')"
            >
              <i-mdi-window-minimize />
            </button>
            <button
              v-if="!themeStore.isMobile"
              class="control-btn maximize"
              @click.stop="toggleMaximize"
              :title="isMaximized ? $gettext('Restore') : $gettext('Maximize')"
            >
              <i-mdi-window-restore v-if="isMaximized" />
              <i-mdi-window-maximize v-else />
            </button>
            <button class="control-btn close" @click.stop="close" :title="$gettext('Close')">
              <i-mdi-close />
            </button>
          </div>
        </div>

        <div class="draggable-window-content">
          <slot />
        </div>

        <template v-if="!locked">
          <div class="resize-handle n" @mousedown="startResize($event, 'n')" />
          <div class="resize-handle s" @mousedown="startResize($event, 's')" />
          <div class="resize-handle e" @mousedown="startResize($event, 'e')" />
          <div class="resize-handle w" @mousedown="startResize($event, 'w')" />
          <div class="resize-handle ne" @mousedown="startResize($event, 'ne')" />
          <div class="resize-handle nw" @mousedown="startResize($event, 'nw')" />
          <div class="resize-handle se" @mousedown="startResize($event, 'se')" />
          <div class="resize-handle sw" @mousedown="startResize($event, 'sw')" />
        </template>
      </div>
    </Transition>
  </Teleport>

  <Teleport :to="dock">
    <Transition name="minimize">
      <div
        v-if="show && minimized"
        class="draggable-window-minimized"
        :style="{
          background: themeVars.cardColor,
          color: themeVars.textColor1,
          '--border-radius': themeVars.borderRadius,
        }"
        @click="restore"
      >
        <slot name="icon">
          <i-mdi-file-document-outline />
        </slot>
        <span>{{ title }}</span>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped lang="scss">
.draggable-window-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.4);
}

.draggable-window {
  position: fixed;
  display: flex;
  flex-direction: column;
  border-radius: var(--border-radius);
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
  overflow: hidden;

  &.maximized {
    border-radius: 0;
  }

  &.dragging,
  &.resizing {
    user-select: none;
  }
}

.draggable-window-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 40px;
  padding: 0 8px 0 16px;
  border-bottom: 1px solid var(--border-color);
  cursor: move;
  flex-shrink: 0;
  user-select: none;

  .maximized & {
    cursor: default;
  }
}

.draggable-window-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 500;
  font-size: 14px;
  color: var(--text-color-1);
}

.draggable-window-controls {
  display: flex;
  flex-shrink: 0;
  gap: 4px;
}

.control-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 28px;
  border: none;
  background: transparent;
  border-radius: 4px;
  cursor: pointer;
  color: var(--text-color-2);
  transition: all 0.2s;

  &:hover {
    background: var(--hover-color);
  }

  &.close:hover {
    background: #e81123;
    color: white;
  }
}

.draggable-window-content {
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.resize-handle {
  position: absolute;

  &.n,
  &.s {
    left: 8px;
    right: 8px;
    height: 6px;
    cursor: ns-resize;
  }

  &.e,
  &.w {
    top: 8px;
    bottom: 8px;
    width: 6px;
    cursor: ew-resize;
  }

  &.n {
    top: -3px;
  }
  &.s {
    bottom: -3px;
  }
  &.e {
    right: -3px;
  }
  &.w {
    left: -3px;
  }

  &.ne,
  &.nw,
  &.se,
  &.sw {
    width: 12px;
    height: 12px;
  }

  &.ne {
    top: -3px;
    right: -3px;
    cursor: nesw-resize;
  }
  &.nw {
    top: -3px;
    left: -3px;
    cursor: nwse-resize;
  }
  &.se {
    bottom: -3px;
    right: -3px;
    cursor: nwse-resize;
  }
  &.sw {
    bottom: -3px;
    left: -3px;
    cursor: nesw-resize;
  }
}

.draggable-window-minimized {
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  padding: 8px 16px;
  border-radius: var(--border-radius);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
  cursor: pointer;
  transition: all 0.2s;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
  }

  // 插槽图标带调用方的 scoped 标记
  :deep(svg) {
    flex-shrink: 0;
  }

  span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
  }
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.window-enter-active,
.window-leave-active {
  transition: all 0.2s;
}

.window-enter-from,
.window-leave-to {
  opacity: 0;
  transform: scale(0.95);
}

.minimize-enter-active,
.minimize-leave-active {
  transition: all 0.2s;
}

.minimize-enter-from,
.minimize-leave-to {
  opacity: 0;
  transform: translateY(20px);
}
</style>
